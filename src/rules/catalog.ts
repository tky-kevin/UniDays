// 課程鍵正規化與白名單比對：規則引擎、API、前端共用。
// 不支援 regex、glob 或任何程式碼；attr 只認白名單欄位。
import { normalizeCourseName } from '../engine/text'
import type { RecordInput, RuleMatch } from './types'

export function normalizeCode(value: string | null | undefined): string {
  if (typeof value !== 'string') return ''
  return value.normalize('NFKC').replace(/\s+/g, '').toUpperCase()
}

export function normalizeName(value: string | null | undefined): string {
  if (typeof value !== 'string') return ''
  return normalizeCourseName(value).toLowerCase()
}

/** 同科目鍵：有課號用正規化課號，否則用正規化課名。 */
export function subjectKey(record: Pick<RecordInput, 'code' | 'name'>): string {
  const code = normalizeCode(record.code)
  return code || normalizeName(record.name)
}

/** assignments 的 key：有課號用正規化課號，無課號用正規化課名。 */
export function assignmentKey(record: Pick<RecordInput, 'code' | 'name'>): string {
  return subjectKey(record)
}

const ATTR_KEYS = new Set([
  'outcome',
  'type',
  'status',
  'term',
  'grade',
  'tag',
  'code',
  'primaryarea',
  'secondaryarea',
  'requirementkind',
  'department',
])

interface ParsedAttr {
  key: string
  value: string
}

function parseAttr(attr: string): ParsedAttr | null {
  const trimmed = attr.trim()
  const match = /^([A-Za-z]+)\s*[:=]\s*(.*)$/.exec(trimmed)
  if (!match) return null
  const key = match[1].toLowerCase()
  if (!ATTR_KEYS.has(key)) return null
  const value = match[2].trim()
  if (!value) return null
  return { key, value }
}

function recordAttribute(record: RecordInput, key: string): string | null {
  switch (key) {
    case 'outcome':
      return typeof record.outcome === 'string' && record.outcome.trim() ? record.outcome.trim() : null
    case 'type':
      return typeof record.type === 'string' && record.type.trim() ? record.type.trim() : null
    case 'status':
      return typeof record.status === 'string' && record.status.trim() ? record.status.trim() : null
    case 'term':
      return typeof record.term === 'string' && record.term.trim() ? record.term.trim() : null
    case 'grade':
      return typeof record.grade === 'string' && record.grade.trim() ? record.grade.trim() : null
    case 'code':
      return normalizeCode(record.code) || null
    case 'tag':
      return record.tags && record.tags.length > 0 ? record.tags.join('\u0000') : null
    case 'primaryarea':
      return typeof record.primaryArea === 'string' && record.primaryArea.trim() ? record.primaryArea.trim() : null
    case 'secondaryarea':
      return typeof record.secondaryArea === 'string' && record.secondaryArea.trim() ? record.secondaryArea.trim() : null
    case 'requirementkind':
      return typeof record.requirementKind === 'string' && record.requirementKind.trim() ? record.requirementKind.trim() : null
    case 'department':
      return typeof record.department === 'string' && record.department.trim() ? record.department.trim() : null
    default:
      return null
  }
}

function attrMatches(attr: string, record: RecordInput): boolean {
  const parsed = parseAttr(attr)
  if (!parsed) return false
  const actual = recordAttribute(record, parsed.key)
  if (actual === null) return false
  if (parsed.key === 'tag') {
    const wanted = parsed.value.toLowerCase()
    return (record.tags ?? []).some((tag) => tag.trim().toLowerCase() === wanted)
  }
  if (parsed.key === 'code') return actual === normalizeCode(parsed.value)
  return actual.toLowerCase() === parsed.value.toLowerCase()
}

function hasAnyCondition(match: RuleMatch): boolean {
  return Boolean(
    match.code ||
      match.codePrefix ||
      match.name ||
      match.namePrefix ||
      match.nameContains ||
      match.attr,
  )
}

/** 所有列出的條件都必須成立（AND）；任一欄位條件不成立即不命中。 */
export function matchesRuleMatch(match: RuleMatch, record: RecordInput): boolean {
  if (!hasAnyCondition(match)) return false
  if (match.code !== undefined) {
    const wanted = normalizeCode(match.code)
    if (!wanted || normalizeCode(record.code) !== wanted) return false
  }
  if (match.codePrefix !== undefined) {
    const prefix = normalizeCode(match.codePrefix)
    if (!prefix || !normalizeCode(record.code).startsWith(prefix)) return false
  }
  if (match.name !== undefined) {
    const wanted = normalizeName(match.name)
    if (!wanted || normalizeName(record.name) !== wanted) return false
  }
  if (match.namePrefix !== undefined) {
    const prefix = normalizeName(match.namePrefix)
    if (!prefix || !normalizeName(record.name).startsWith(prefix)) return false
  }
  if (match.nameContains !== undefined) {
    const needle = normalizeName(match.nameContains)
    if (!needle || !normalizeName(record.name).includes(needle)) return false
  }
  if (match.attr !== undefined) {
    if (!attrMatches(match.attr, record)) return false
  }
  return true
}

/** 課程名稱／課號是否對到課程清單中的任一項（用於 requirements／subCategories）。 */
export function courseInList(
  record: Pick<RecordInput, 'code' | 'name'>,
  courses: readonly string[] | undefined,
): boolean {
  if (!courses || courses.length === 0) return false
  const code = normalizeCode(record.code)
  const name = normalizeName(record.name)
  // AIS 課名可能帶有教務系統序號前綴，例如「28-資工系專題(一)」。
  const nameWithoutSequence = normalizeName(record.name.replace(/^\s*\d{1,3}\s*[-－]\s*/, ''))
  return courses.some((entry) => {
    const wantedCode = normalizeCode(entry)
    if (code && wantedCode === code) return true
    const wantedName = normalizeName(entry)
    return wantedName === name || (nameWithoutSequence !== name && wantedName === nameWithoutSequence)
  })
}
