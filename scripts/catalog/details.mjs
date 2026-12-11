// 課程明細 bounded ingestion：重用 ntou-ais-protocol 的公開目錄 + 課程大綱。
// 只抓指定學期與系所；先修保留原文，只有 parser 明確給課號才會有 codes。
// 用法：
//   AIS_PROTOCOL_DIR=C:/Users/tkyke/Desktop/ntou-ais-protocol \
//   npm run catalog:details -- --term 115-1 --dept 資訊工程 --dept 商船
import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import { loadDatabaseEnv } from '../db/load-env.mjs'

const root = process.cwd()
const args = process.argv.slice(2)

function values(name) {
  const found = []
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === `--${name}` && args[index + 1] !== undefined) {
      found.push(args[index + 1])
      index += 1
    }
  }
  return found
}

function flag(name) {
  return values(name)[0]
}

function has(name) {
  return args.includes(`--${name}`)
}

function requirementKind(value) {
  if (typeof value !== 'string') return 'unknown'
  if (value.includes('必修')) return 'required'
  if (value.includes('選修')) return 'elective'
  if (value.includes('通識')) return 'generalEducation'
  return 'unknown'
}

function protocolDir() {
  const explicit = flag('protocol-dir') ?? process.env.AIS_PROTOCOL_DIR
  if (!explicit) throw new Error('缺少 AIS_PROTOCOL_DIR，或使用 --protocol-dir。')
  const resolved = path.resolve(explicit)
  if (!existsSync(path.join(resolved, 'dist', 'src', 'index.js'))) {
    throw new Error(`找不到 ${resolved}/dist/src/index.js；請先在該資料夾 npm run build。`)
  }
  return resolved
}

function selected(department) {
  if (has('all')) return true
  const filters = values('dept')
  const effective = filters.length > 0 ? filters : ['資訊工程', '商船']
  return effective.some((filter) => department.includes(filter))
}

function bilingual(value) {
  if (typeof value !== 'object' || value === null) return { zh: null, en: null }
  return {
    zh: typeof value.zh === 'string' ? value.zh : null,
    en: typeof value.en === 'string' ? value.en : null,
  }
}

async function main() {
  const term = flag('term')
  if (!term || !/^\d{3}-[1-4]$/.test(term)) throw new Error('請用 --term 115-1 指定學期')
  const [year, termNo] = term.split('-')
  const dir = protocolDir()
  const dryRun = has('dry-run')
  const deptFilters = has('all') ? ['all'] : (values('dept').length > 0 ? values('dept') : ['資訊工程', '商船'])

  const { AisClient } = await import(pathToFileURL(path.join(dir, 'dist', 'src', 'index.js')).href)
  const client = new AisClient({
    captchaSolver: { solve: async () => { throw new Error('公開目錄不需要驗證碼') } },
  })

  const first = await client.readCatalogPage(year, termNo, 1)
  const totalPages = Number(first.totalPages ?? 0)
  if (!Number.isInteger(totalPages) || totalPages < 1) throw new Error(`catalog 總頁數不正確：${first.totalPages}`)

  const details = new Map()
  const failures = []
  for (let pageNo = 1; pageNo <= totalPages; pageNo += 1) {
    const page = pageNo === 1 ? first : await client.readCatalogPage(year, termNo, pageNo)
    const names = new Map((page.courses ?? []).map((course) => [course.courseCode, course.name]))
    for (const offering of page.offerings ?? []) {
      if (!selected(String(offering.department ?? ''))) continue
      try {
        const snapshot = await client.readCourseDetail(offering.offeringId)
        details.set(offering.offeringId, {
          offering,
          name: names.get(offering.courseCode) ?? offering.courseCode,
          detail: snapshot.detail,
        })
      } catch (error) {
        failures.push({
          offeringId: offering.offeringId,
          courseCode: offering.courseCode,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    console.log(JSON.stringify({ level: 'info', message: `details page ${pageNo}/${totalPages}`, selected: details.size, failures: failures.length }))
  }

  console.log(JSON.stringify({ level: 'info', message: 'details 解析完成', total: details.size, failures: failures.length, dryRun }))
  if (dryRun) return

  const clientDb = new pg.Client({ connectionString: loadDatabaseEnv(root) })
  await clientDb.connect()
  try {
    await clientDb.query('begin')
    for (const { offering, name, detail } of details.values()) {
      const objective = bilingual(detail.objective)
      const prerequisites = bilingual(detail.prerequisites)
      const code = offering.courseCode
      await clientDb.query(
        `insert into courses
           (course_code, course_name_zh, course_name_en, credits, hours, department, requirement_kind,
            primary_area, secondary_area, curriculum_attribute, english_medium, description,
            objective_zh, objective_en, prerequisites_text_zh, prerequisites_text_en,
            core_competencies, sustainable_goals, feature_domains, source_pkno, last_seen_term, raw)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb)
         on conflict (course_code) do update
           -- S5 根本解：courses 是課號索引，同課號多班不互蓋，只填 null。
           -- 每班差異欄（系／PKNO／時間）以 course_offerings 各列為準。
           set course_name_zh = coalesce(courses.course_name_zh, excluded.course_name_zh),
               course_name_en = coalesce(courses.course_name_en, excluded.course_name_en),
               credits = case when courses.credits = 0 then excluded.credits else courses.credits end,
               hours = coalesce(courses.hours, excluded.hours),
               department = coalesce(courses.department, excluded.department),
               requirement_kind = case when courses.requirement_kind is not null and courses.requirement_kind != 'unknown' then courses.requirement_kind else excluded.requirement_kind end,
               primary_area = coalesce(courses.primary_area, excluded.primary_area),
               secondary_area = coalesce(courses.secondary_area, excluded.secondary_area),
               curriculum_attribute = coalesce(courses.curriculum_attribute, excluded.curriculum_attribute),
               english_medium = coalesce(courses.english_medium, excluded.english_medium),
               description = coalesce(courses.description, excluded.description),
               objective_zh = coalesce(courses.objective_zh, excluded.objective_zh),
               objective_en = coalesce(courses.objective_en, excluded.objective_en),
               prerequisites_text_zh = coalesce(courses.prerequisites_text_zh, excluded.prerequisites_text_zh),
               prerequisites_text_en = coalesce(courses.prerequisites_text_en, excluded.prerequisites_text_en),
               core_competencies = coalesce(courses.core_competencies, excluded.core_competencies),
               sustainable_goals = case when courses.sustainable_goals = '{}' then excluded.sustainable_goals else courses.sustainable_goals end,
               feature_domains = case when courses.feature_domains = '{}' then excluded.feature_domains else courses.feature_domains end,
               source_pkno = coalesce(courses.source_pkno, excluded.source_pkno),
               last_seen_term = excluded.last_seen_term,
               updated_at = now()`,
        [
          code,
          name,
          detail.englishTitle ?? null,
          Number(detail.credits ?? offering.credits ?? 0),
          detail.hours ?? null,
          detail.department ?? offering.department ?? null,
          requirementKind(detail.requirementDisplay ?? offering.sourceRequirement),
          detail.primaryArea ?? null,
          detail.secondaryArea ?? null,
          detail.curriculumAttribute ?? null,
          detail.englishMedium ?? null,
          detail.description ?? null,
          objective.zh,
          objective.en,
          prerequisites.zh,
          prerequisites.en,
          detail.coreCompetencies ?? null,
          Array.isArray(detail.sustainableDevelopmentGoals) ? detail.sustainableDevelopmentGoals : [],
          Array.isArray(detail.featureDomains) ? detail.featureDomains : [],
          detail.sourceReference?.pkno ?? null,
          term,
          JSON.stringify(detail),
        ],
      )
      await clientDb.query(
        `update course_offerings
            set meeting_slots = $3::jsonb,
                schedule_status = $4,
                classroom = $5,
                distance_learning = $6,
                hours = coalesce($7, hours),
                -- S5 根本解：PKNO 按班存。每班 detail 頁 PKNO 不同，
                -- 同課號多班不再共用 courses.source_pkno。
                source_pkno = coalesce($9, source_pkno),
                fetched_at = now(),
                raw = raw || $8::jsonb
          where offering_id = $1 and course_code = $2`,
        [
          offering.offeringId,
          code,
          JSON.stringify(Array.isArray(detail.meetingSlots) ? detail.meetingSlots : []),
          detail.scheduleStatus ?? 'unknown',
          detail.meetingSlots?.find((slot) => slot.room)?.room ?? null,
          detail.distanceLearningDisplay ? detail.distanceLearningDisplay.includes('是') : null,
          detail.hours ?? null,
          JSON.stringify({ detail }),
          detail.sourceReference?.pkno ?? null,
        ],
      )
      if (prerequisites.zh || prerequisites.en) {
        await clientDb.query(
          `insert into course_prerequisites
             (course_code, prerequisite_text_zh, prerequisite_text_en, prerequisite_codes, confidence, source)
           values ($1, $2, $3, '{}', 'text-only', 'AIS')
           on conflict (course_code) do update
             set prerequisite_text_zh = excluded.prerequisite_text_zh,
                 prerequisite_text_en = excluded.prerequisite_text_en,
                 confidence = 'text-only',
                 source = 'AIS',
                 updated_at = now()`,
          [code, prerequisites.zh, prerequisites.en],
        )
      }
    }
    const scope = `${term}:details:${deptFilters.join('+')}`
    await clientDb.query(
      `insert into course_catalog_sync_state (scope, last_success_at, last_result, coverage, warnings)
       values ($1, now(), $2, $3::jsonb, $4::jsonb)
       on conflict (scope) do update
         set last_success_at = now(), last_result = excluded.last_result,
             coverage = excluded.coverage, warnings = excluded.warnings, updated_at = now()`,
      [
        scope,
        failures.length > 0 ? 'partial' : 'ok',
        JSON.stringify({ pages: totalPages, details: details.size, failures: failures.length, departments: deptFilters }),
        JSON.stringify(failures.slice(0, 100)),
      ],
    )
    await clientDb.query('commit')
  } catch (error) {
    await clientDb.query('rollback')
    throw error
  } finally {
    await clientDb.end()
  }
  console.log(JSON.stringify({ level: 'info', message: 'details ingestion 完成', details: details.size, failures: failures.length }))
}

main().catch((error) => {
  console.error(JSON.stringify({ level: 'error', message: error instanceof Error ? error.message : String(error) }))
  process.exitCode = 1
})
