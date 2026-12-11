// 課程主檔 bounded ingestion：重用 ntou-ais-protocol 的公開目錄 CLI。
// 用法：
//   AIS_PROTOCOL_DIR=C:/Users/tkyke/Desktop/ntou-ais-protocol \
//   npm run catalog:ingest -- --term 115-1 --dept 資訊工程 --dept 商船
// 只抓指定學期與系所；不抓全校完整目錄，也不保證未來開課。
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { loadDatabaseEnv } from '../db/load-env.mjs'

const root = process.cwd()

function flagValues(name) {
  const values = []
  const args = process.argv.slice(2)
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === `--${name}` && args[index + 1] !== undefined) {
      values.push(args[index + 1])
      index += 1
    }
  }
  return values
}

function flag(name) {
  return flagValues(name)[0]
}

function hasFlag(name) {
  return process.argv.slice(2).includes(`--${name}`)
}

function termLabel(raw) {
  if (!/^\d{4}$/.test(raw)) throw new Error(`AIS 學期格式不正確：${raw}`)
  return `${raw.slice(0, 3)}-${raw.slice(3)}`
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
  if (!explicit) {
    throw new Error(
      '缺少 AIS_PROTOCOL_DIR。請指向 ntou-ais-protocol 資料夾，或使用 --protocol-dir。',
    )
  }
  const resolved = path.resolve(explicit)
  if (!existsSync(path.join(resolved, 'scripts', 'cli.ts'))) {
    throw new Error(`AIS_PROTOCOL_DIR 不是 ntou-ais-protocol：${resolved}`)
  }
  return resolved
}

function readCatalogPage(dir, year, term, page) {
  const raw = execFileSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/cli.ts', 'catalog', '--year', year, '--term', term, '--page', String(page)],
    { cwd: dir, encoding: 'utf8', timeout: 120_000, maxBuffer: 20 * 1024 * 1024 },
  )
  const start = raw.indexOf('{')
  if (start < 0) throw new Error(`catalog page ${page} 沒有 JSON 輸出`)
  return JSON.parse(raw.slice(start))
}

function selectedDepartment(department) {
  if (hasFlag('all')) return true
  const filters = flagValues('dept')
  const effective = filters.length > 0 ? filters : ['資訊工程', '商船']
  return effective.some((filter) => department.includes(filter))
}

async function main() {
  const term = flag('term')
  if (!term || !/^\d{3}-[1-4]$/.test(term)) {
    throw new Error('請用 --term 115-1 指定學期')
  }
  const [year, termNo] = term.split('-')
  const aisTerm = `${year}${termNo}`
  const dir = protocolDir()
  const dryRun = hasFlag('dry-run')
  const deptFilters = hasFlag('all') ? ['all'] : (flagValues('dept').length > 0 ? flagValues('dept') : ['資訊工程', '商船'])

  console.log(JSON.stringify({ level: 'info', message: 'catalog ingest 開始', term, departments: deptFilters }))

  const first = readCatalogPage(dir, year, termNo, 1)
  const totalPages = Number(first.totalPages ?? 0)
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    throw new Error(`catalog 回傳總頁數不正確：${first.totalPages}`)
  }

  const courses = new Map()
  const offerings = new Map()
  let scannedRows = 0
  for (let pageNo = 1; pageNo <= totalPages; pageNo += 1) {
    const page = pageNo === 1 ? first : readCatalogPage(dir, year, termNo, pageNo)
    const names = new Map(
      (page.courses ?? []).map((course) => [course.courseCode, course.name]),
    )
    for (const offering of page.offerings ?? []) {
      scannedRows += 1
      if (!selectedDepartment(String(offering.department ?? ''))) continue
      const name = names.get(offering.courseCode) ?? offering.courseCode
      const kind = requirementKind(offering.sourceRequirement)
      // S5 根本解：courses 是課號索引，同課號多班不准互蓋，first-wins。
      // 每班的系／老師／時間住在 offerings（按 offeringId），不在這裡。
      if (!courses.has(offering.courseCode)) {
        courses.set(offering.courseCode, {
          courseCode: offering.courseCode,
          courseName: name,
          credits: Number(offering.credits ?? 0),
          department: offering.department ?? null,
          requirementKind: kind,
          lastSeenTerm: term,
          raw: { source: 'catalog-list', term: aisTerm, offering },
        })
      }
      offerings.set(offering.offeringId, {
        ...offering,
        courseCode: offering.courseCode,
        term,
        section: offering.section ?? '',
        department: offering.department ?? null,
        instructors: Array.isArray(offering.instructors) ? offering.instructors : [],
        requirementKind: kind,
        credits: Number(offering.credits ?? 0),
      })
    }
    console.log(JSON.stringify({ level: 'info', message: `page ${pageNo}/${totalPages}`, selectedCourses: courses.size, selectedOfferings: offerings.size }))
  }

  console.log(JSON.stringify({ level: 'info', message: 'catalog ingest 解析完成', totalRows: first.totalRows, scannedRows, courses: courses.size, offerings: offerings.size, dryRun }))
  if (dryRun) return

  const connectionString = loadDatabaseEnv(root)
  const client = new pg.Client({ connectionString })
  await client.connect()
  try {
    await client.query('begin')
    for (const course of courses.values()) {
      await client.query(
        `insert into courses
           (course_code, course_name_zh, credits, department, requirement_kind, last_seen_term, raw)
         values ($1, $2, $3, $4, $5, $6, $7::jsonb)
         on conflict (course_code) do update
           -- S5 根本解：courses 是課號索引，同課號多班不互蓋。
           -- 系／選別只填 null（first-known-wins），課名學分各班相同才可更新；
           -- 每班差異欄（系／老師／時間／PKNO）以 offerings 為準。
           set course_name_zh = coalesce(courses.course_name_zh, excluded.course_name_zh),
               credits = case when courses.credits = 0 then excluded.credits else courses.credits end,
               department = coalesce(courses.department, excluded.department),
               requirement_kind = case
                 when courses.requirement_kind is not null and courses.requirement_kind != 'unknown'
                   then courses.requirement_kind
                 else excluded.requirement_kind
               end,
               last_seen_term = excluded.last_seen_term,
               updated_at = now()`,
        [course.courseCode, course.courseName, course.credits, course.department, course.requirementKind, course.lastSeenTerm, JSON.stringify(course.raw)],
      )
    }
    for (const offering of offerings.values()) {
      await client.query(
        `insert into course_offerings
           (offering_id, course_code, term, section, department, instructors, requirement_kind,
            credits, meeting_slots, schedule_status, raw)
         values ($1, $2, $3, $4, $5, $6, $7, $8, '[]'::jsonb, 'unknown', $9::jsonb)
         on conflict (offering_id) do update
           set section = excluded.section,
               department = excluded.department,
               instructors = excluded.instructors,
               requirement_kind = excluded.requirement_kind,
               credits = excluded.credits,
               raw = excluded.raw,
               fetched_at = now()`,
        [
          offering.offeringId,
          offering.courseCode,
          offering.term,
          offering.section,
          offering.department,
          offering.instructors,
          offering.requirementKind,
          offering.credits,
          JSON.stringify({ source: 'catalog-list', term: aisTerm, offering }),
        ],
      )
    }
    const scope = `${term}:${deptFilters.join('+')}`
    await client.query(
      `insert into course_catalog_sync_state (scope, last_success_at, last_result, coverage, warnings)
       values ($1, now(), 'ok', $2::jsonb, '[]'::jsonb)
       on conflict (scope) do update
         set last_success_at = now(), last_result = 'ok', coverage = excluded.coverage, warnings = '[]'::jsonb, updated_at = now()`,
      [scope, JSON.stringify({ pages: totalPages, totalRows: first.totalRows, scannedRows, courses: courses.size, offerings: offerings.size, departments: deptFilters })],
    )
    await client.query('commit')
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    await client.end()
  }
  console.log(JSON.stringify({ level: 'info', message: 'catalog ingest 完成', courses: courses.size, offerings: offerings.size }))
}

main().catch((error) => {
  console.error(JSON.stringify({ level: 'error', message: error instanceof Error ? error.message : String(error) }))
  process.exitCode = 1
})
