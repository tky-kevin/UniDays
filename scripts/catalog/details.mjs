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
           set course_name_zh = excluded.course_name_zh,
               course_name_en = coalesce(excluded.course_name_en, courses.course_name_en),
               credits = excluded.credits,
               hours = coalesce(excluded.hours, courses.hours),
               department = coalesce(excluded.department, courses.department),
               requirement_kind = case when excluded.requirement_kind = 'unknown' then courses.requirement_kind else excluded.requirement_kind end,
               primary_area = coalesce(excluded.primary_area, courses.primary_area),
               secondary_area = coalesce(excluded.secondary_area, courses.secondary_area),
               curriculum_attribute = coalesce(excluded.curriculum_attribute, courses.curriculum_attribute),
               english_medium = coalesce(excluded.english_medium, courses.english_medium),
               description = coalesce(excluded.description, courses.description),
               objective_zh = coalesce(excluded.objective_zh, courses.objective_zh),
               objective_en = coalesce(excluded.objective_en, courses.objective_en),
               prerequisites_text_zh = coalesce(excluded.prerequisites_text_zh, courses.prerequisites_text_zh),
               prerequisites_text_en = coalesce(excluded.prerequisites_text_en, courses.prerequisites_text_en),
               core_competencies = coalesce(excluded.core_competencies, courses.core_competencies),
               sustainable_goals = excluded.sustainable_goals,
               feature_domains = excluded.feature_domains,
               source_pkno = coalesce(excluded.source_pkno, courses.source_pkno),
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
