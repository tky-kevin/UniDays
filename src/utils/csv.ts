// 固定欄位 CSV 解析：courseCode,courseName,credits,category,status,term
// 不猜欄位對應、不部分寫入；任何一列錯誤都回報行號，由 UI 阻擋整批匯入。
export interface ParsedRecordRow {
  line: number
  courseCode: string
  courseName: string | null
  credits: number
  category: string
  status: string
  term: string | null
}

export interface CsvProblem {
  line: number
  message: string
}

export interface CsvParseResult {
  rows: ParsedRecordRow[]
  problems: CsvProblem[]
}

const CATEGORIES = new Set(['CE', 'REQ', 'ELE', 'required', 'elective', 'unknown'])
const STATUSES = new Set(['passed', 'failed', 'inProgress', 'transfer', 'waived', 'excluded', 'unknown'])
const HEADER = ['coursecode', 'coursename', 'credits', 'category', 'status', 'term'] as const

/** 支援雙引號、逗號與 "" 跳脫；不做多行欄位（CSV 匯入不需要）。 */
export function splitCsvLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        quoted = !quoted
      }
      continue
    }
    if (char === ',' && !quoted) {
      fields.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  fields.push(current.trim())
  return fields
}

function normalizeHeader(value: string): string {
  return value.replace(/^﻿/, '').trim().toLowerCase()
}

export function parseRecordsCsv(text: string): CsvParseResult {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((line) => line.trim().length > 0)
  if (lines.length === 0) {
    return { rows: [], problems: [{ line: 0, message: '檔案是空的。' }] }
  }

  const header = splitCsvLine(lines[0]).map(normalizeHeader)
  const indexOf = (name: string): number => header.indexOf(name)
  const missing = ['coursecode', 'credits', 'status'].filter((name) => indexOf(name) < 0)
  if (missing.length > 0) {
    return {
      rows: [],
      problems: [{ line: 1, message: `缺少必要欄位：${missing.join('、')}。標頭需包含 ${HEADER.join(',')}。` }],
    }
  }

  const rows: ParsedRecordRow[] = []
  const problems: CsvProblem[] = []
  for (let index = 1; index < lines.length; index += 1) {
    const lineNumber = index + 1
    const fields = splitCsvLine(lines[index])
    const value = (name: string): string => {
      const position = indexOf(name)
      return position >= 0 ? (fields[position] ?? '').trim() : ''
    }
    const courseCode = value('coursecode')
    const courseName = value('coursename')
    const creditsRaw = value('credits')
    const category = value('category') || 'unknown'
    const status = value('status')
    const term = value('term')

    if (courseCode.length === 0 || courseCode.length > 40) {
      problems.push({ line: lineNumber, message: 'courseCode 必須是 1–40 字元。' })
    }
    const credits = Number(creditsRaw)
    if (!Number.isFinite(credits) || credits < 0 || credits > 60) {
      problems.push({ line: lineNumber, message: 'credits 必須是 0–60 的數字。' })
    }
    if (!CATEGORIES.has(category)) {
      problems.push({ line: lineNumber, message: `category 不支援：${category}` })
    }
    if (!STATUSES.has(status)) {
      problems.push({ line: lineNumber, message: `status 不支援：${status}` })
    }
    if (term.length > 0 && !/^\d{3}-[1-4]$/.test(term)) {
      problems.push({ line: lineNumber, message: 'term 格式必須是 115-1。' })
    }
    if (courseName.length > 200) {
      problems.push({ line: lineNumber, message: 'courseName 最多 200 字元。' })
    }

    rows.push({
      line: lineNumber,
      courseCode,
      courseName: courseName.length > 0 ? courseName : null,
      credits: Math.round(credits * 10) / 10,
      category,
      status,
      term: term.length > 0 ? term : null,
    })
  }

  return { rows, problems }
}
