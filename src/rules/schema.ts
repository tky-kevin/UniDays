// 規則 JSON 驗證：基本欄位與 advanced 共用同一份 schema，前後端與 AI 匯入都走這裡。
import {
  DEFAULT_PASSING_SCORE,
  MAX_RULE_CREDITS,
  RULE_SCHEMA_VERSION,
  type DeriveRule,
  type RuleAdvanced,
  type RuleCap,
  type RuleCategory,
  type RuleChecklistItem,
  type RuleClassifyEntry,
  type RuleDefinition,
  type RuleDeriveEntry,
  type RuleMatch,
  type RuleRequirement,
  type RuleSubCategory,
  type RuleTagRule,
} from './types'

export interface RuleProblem {
  field: string
  reason: string
}

export type RuleValidation =
  | { ok: true; rule: RuleDefinition }
  | { ok: false; problems: RuleProblem[] }

const MAX_TEXT = 300
const MAX_LIST = 400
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown, field: string, problems: RuleProblem[], optional = false): string | null {
  if (value === undefined || value === null) {
    if (!optional) problems.push({ field, reason: '必填' })
    return null
  }
  if (typeof value !== 'string') {
    problems.push({ field, reason: '必須是字串' })
    return null
  }
  const trimmed = value.trim()
  if (!trimmed) {
    if (!optional) problems.push({ field, reason: '不可空白' })
    return null
  }
  if (trimmed.length > MAX_TEXT) {
    problems.push({ field, reason: `最多 ${MAX_TEXT} 字元` })
    return null
  }
  return trimmed
}

function credits(value: unknown, field: string, problems: RuleProblem[], min = 0): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > MAX_RULE_CREDITS) {
    problems.push({ field, reason: `必須是 ${min}–${MAX_RULE_CREDITS} 的數字` })
    return null
  }
  return Math.round(value * 100) / 100
}

function stringList(
  value: unknown,
  field: string,
  problems: RuleProblem[],
  options: { unique?: boolean; max?: number } = {},
): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    problems.push({ field, reason: '必須是陣列' })
    return undefined
  }
  const max = options.max ?? MAX_LIST
  if (value.length > max) {
    problems.push({ field, reason: `最多 ${max} 項` })
    return undefined
  }
  const result: string[] = []
  const seen = new Set<string>()
  value.forEach((entry, index) => {
    if (typeof entry !== 'string' || entry.trim() === '') {
      problems.push({ field: `${field}[${index}]`, reason: '必須是非空字串' })
      return
    }
    const trimmed = entry.trim()
    if (trimmed.length > MAX_TEXT) {
      problems.push({ field: `${field}[${index}]`, reason: `最多 ${MAX_TEXT} 字元` })
      return
    }
    if (options.unique) {
      const key = trimmed.toLowerCase()
      if (seen.has(key)) {
        problems.push({ field: `${field}[${index}]`, reason: '重複項目' })
        return
      }
      seen.add(key)
    }
    result.push(trimmed)
  })
  return result
}

const MATCH_KEYS = new Set(['code', 'codePrefix', 'name', 'namePrefix', 'nameContains', 'attr'])

function parseMatch(value: unknown, field: string, problems: RuleProblem[]): RuleMatch | null {
  if (!isRecord(value)) {
    problems.push({ field, reason: '必須是物件' })
    return null
  }
  const match: RuleMatch = {}
  let count = 0
  for (const key of Object.keys(value)) {
    if (!MATCH_KEYS.has(key)) {
      problems.push({ field: `${field}.${key}`, reason: '不支援的比對欄位（只允許 code／codePrefix／name／namePrefix／nameContains／attr）' })
    }
  }
  for (const key of ['code', 'codePrefix', 'name', 'namePrefix', 'nameContains'] as const) {
    if (value[key] === undefined) continue
    const parsed = text(value[key], `${field}.${key}`, problems)
    if (parsed) {
      match[key] = parsed
      count += 1
    }
  }
  if (value.attr !== undefined) {
    const attr = text(value.attr, `${field}.attr`, problems)
    if (attr) {
      const parsed = /^([A-Za-z]+)\s*[:=]\s*(.+)$/.exec(attr)
      if (!parsed || !ATTR_KEYS.has(parsed[1].toLowerCase())) {
        problems.push({
          field: `${field}.attr`,
          reason: 'attr 必須是 key:value，key 只允許 outcome／type／status／term／grade／tag／code／primaryArea／secondaryArea／requirementKind／department',
        })
      } else {
        match.attr = `${parsed[1].toLowerCase()}:${parsed[2].trim()}`
        count += 1
      }
    }
  }
  if (count === 0) problems.push({ field, reason: '至少需要一個比對條件' })
  return match
}

function parseAdvanced(
  value: unknown,
  categoryIds: ReadonlySet<string>,
  checklistIds: ReadonlySet<string>,
  problems: RuleProblem[],
): RuleAdvanced | undefined {
  if (value === undefined || value === null) return undefined
  if (!isRecord(value)) {
    problems.push({ field: 'advanced', reason: '必須是物件' })
    return undefined
  }
  const allowed = new Set([
    'priority',
    'subCategories',
    'caps',
    'classify',
    'exclude',
    'tagRules',
    'requirements',
    'derive',
    'termCredits',
  ])
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) problems.push({ field: `advanced.${key}`, reason: '不支援的進階欄位' })
  }
  const advanced: RuleAdvanced = {}

  if (value.priority !== undefined) {
    const list = stringList(value.priority, 'advanced.priority', problems, { unique: true })
    if (list) {
      list.forEach((id, index) => {
        if (!categoryIds.has(id)) problems.push({ field: `advanced.priority[${index}]`, reason: `找不到分類 ${id}` })
      })
      advanced.priority = list
    }
  }

  if (value.subCategories !== undefined) {
    if (!Array.isArray(value.subCategories)) {
      problems.push({ field: 'advanced.subCategories', reason: '必須是陣列' })
    } else if (value.subCategories.length > 100) {
      problems.push({ field: 'advanced.subCategories', reason: '最多 100 項' })
    } else {
      const ids = new Set<string>()
      const items: RuleSubCategory[] = []
      value.subCategories.forEach((raw, index) => {
        const prefix = `advanced.subCategories[${index}]`
        if (!isRecord(raw)) {
          problems.push({ field: prefix, reason: '必須是物件' })
          return
        }
        for (const key of Object.keys(raw)) {
          if (!['id', 'name', 'parent', 'minCredits', 'maxCredits', 'courses', 'tags', 'note'].includes(key)) {
            problems.push({ field: `${prefix}.${key}`, reason: '不支援的欄位' })
          }
        }
        const id = text(raw.id, `${prefix}.id`, problems)
        const name = text(raw.name, `${prefix}.name`, problems)
        const parent = text(raw.parent, `${prefix}.parent`, problems)
        const minCredits = credits(raw.minCredits, `${prefix}.minCredits`, problems)
        let maxCredits: number | null | undefined
        if (raw.maxCredits !== undefined && raw.maxCredits !== null) {
          maxCredits = credits(raw.maxCredits, `${prefix}.maxCredits`, problems)
          if (maxCredits !== null && minCredits !== null && maxCredits < minCredits) {
            problems.push({ field: `${prefix}.maxCredits`, reason: '不可小於 minCredits' })
          }
        }
        const courses = stringList(raw.courses, `${prefix}.courses`, problems, { unique: true })
        const tags = stringList(raw.tags, `${prefix}.tags`, problems, { unique: true })
        const note = text(raw.note, `${prefix}.note`, problems, true)
        if (id) {
          if (ids.has(id)) problems.push({ field: `${prefix}.id`, reason: '重複的 id' })
          ids.add(id)
        }
        if (parent && !categoryIds.has(parent)) {
          problems.push({ field: `${prefix}.parent`, reason: `找不到分類 ${parent}` })
        }
        if (id && name && parent && minCredits !== null) {
          items.push({
            id,
            name,
            parent,
            minCredits,
            ...(maxCredits !== undefined && maxCredits !== null ? { maxCredits } : {}),
            ...(courses && courses.length > 0 ? { courses } : {}),
            ...(tags && tags.length > 0 ? { tags } : {}),
            ...(note ? { note } : {}),
          })
        }
      })
      advanced.subCategories = items
    }
  }

  if (value.caps !== undefined) {
    if (!Array.isArray(value.caps)) {
      problems.push({ field: 'advanced.caps', reason: '必須是陣列' })
    } else if (value.caps.length > 100) {
      problems.push({ field: 'advanced.caps', reason: '最多 100 項' })
    } else {
      const items: RuleCap[] = []
      const seen = new Set<string>()
      value.caps.forEach((raw, index) => {
        const prefix = `advanced.caps[${index}]`
        if (!isRecord(raw)) {
          problems.push({ field: prefix, reason: '必須是物件' })
          return
        }
        for (const key of Object.keys(raw)) {
          if (!['scope', 'id', 'maxCredits', 'overflowTo', 'overflowMaxCredits', 'inCategory'].includes(key)) {
            problems.push({ field: `${prefix}.${key}`, reason: '不支援的欄位' })
          }
        }
        const scope = raw.scope
        if (scope !== 'category' && scope !== 'tag') {
          problems.push({ field: `${prefix}.scope`, reason: '必須是 category 或 tag' })
        }
        const id = text(raw.id, `${prefix}.id`, problems)
        const maxCredits = credits(raw.maxCredits, `${prefix}.maxCredits`, problems)
        const overflowTo = text(raw.overflowTo, `${prefix}.overflowTo`, problems, true)
        let overflowMaxCredits: number | undefined
        if (raw.overflowMaxCredits !== undefined) {
          if (scope !== 'category') {
            problems.push({ field: `${prefix}.overflowMaxCredits`, reason: '只支援 scope=category 的上限' })
          } else if (!overflowTo) {
            problems.push({ field: `${prefix}.overflowMaxCredits`, reason: '需要搭配 overflowTo' })
          } else {
            const parsed = credits(raw.overflowMaxCredits, `${prefix}.overflowMaxCredits`, problems)
            if (parsed !== null) overflowMaxCredits = parsed
          }
        }
        let inCategory: string | undefined
        if (raw.inCategory !== undefined) {
          if (scope !== 'tag') {
            problems.push({ field: `${prefix}.inCategory`, reason: '只支援 scope=tag 的上限' })
          } else {
            const parsed = text(raw.inCategory, `${prefix}.inCategory`, problems)
            if (parsed && !categoryIds.has(parsed)) {
              problems.push({ field: `${prefix}.inCategory`, reason: `找不到分類 ${parsed}` })
            } else if (parsed) {
              inCategory = parsed
            }
          }
        }
        if (id) {
          const key = `${scope}:${id}`
          if (seen.has(key)) problems.push({ field: `${prefix}.id`, reason: '重複的上限設定' })
          seen.add(key)
          if (scope === 'category' && !categoryIds.has(id)) {
            problems.push({ field: `${prefix}.id`, reason: `找不到分類 ${id}` })
          }
        }
        if (overflowTo && !categoryIds.has(overflowTo)) {
          problems.push({ field: `${prefix}.overflowTo`, reason: `找不到分類 ${overflowTo}` })
        }
        if ((scope === 'category' || scope === 'tag') && id && maxCredits !== null) {
          items.push({
            scope,
            id,
            maxCredits,
            ...(overflowTo ? { overflowTo } : {}),
            ...(overflowMaxCredits !== undefined ? { overflowMaxCredits } : {}),
            ...(inCategory ? { inCategory } : {}),
          })
        }
      })
      advanced.caps = items
    }
  }

  if (value.classify !== undefined) {
    if (!Array.isArray(value.classify)) {
      problems.push({ field: 'advanced.classify', reason: '必須是陣列' })
    } else if (value.classify.length > 200) {
      problems.push({ field: 'advanced.classify', reason: '最多 200 項' })
    } else {
      const items: RuleClassifyEntry[] = []
      value.classify.forEach((raw, index) => {
        const prefix = `advanced.classify[${index}]`
        if (!isRecord(raw)) {
          problems.push({ field: prefix, reason: '必須是物件' })
          return
        }
        for (const key of Object.keys(raw)) {
          if (!['match', 'to', 'tags'].includes(key)) {
            problems.push({ field: `${prefix}.${key}`, reason: '不支援的欄位' })
          }
        }
        const match = parseMatch(raw.match, `${prefix}.match`, problems)
        const to = text(raw.to, `${prefix}.to`, problems)
        const tags = stringList(raw.tags, `${prefix}.tags`, problems, { unique: true })
        if (to && !categoryIds.has(to)) problems.push({ field: `${prefix}.to`, reason: `找不到分類 ${to}` })
        if (match && to && categoryIds.has(to)) {
          items.push({ match, to, ...(tags && tags.length > 0 ? { tags } : {}) })
        }
      })
      advanced.classify = items
    }
  }

  if (value.exclude !== undefined) {
    if (!Array.isArray(value.exclude)) {
      problems.push({ field: 'advanced.exclude', reason: '必須是陣列' })
    } else if (value.exclude.length > 200) {
      problems.push({ field: 'advanced.exclude', reason: '最多 200 項' })
    } else {
      const items: RuleMatch[] = []
      value.exclude.forEach((raw, index) => {
        const match = parseMatch(raw, `advanced.exclude[${index}]`, problems)
        if (match) items.push(match)
      })
      advanced.exclude = items
    }
  }

  if (value.tagRules !== undefined) {
    if (!Array.isArray(value.tagRules)) {
      problems.push({ field: 'advanced.tagRules', reason: '必須是陣列' })
    } else if (value.tagRules.length > 100) {
      problems.push({ field: 'advanced.tagRules', reason: '最多 100 項' })
    } else {
      const items: RuleTagRule[] = []
      const seen = new Set<string>()
      value.tagRules.forEach((raw, index) => {
        const prefix = `advanced.tagRules[${index}]`
        if (!isRecord(raw)) {
          problems.push({ field: prefix, reason: '必須是物件' })
          return
        }
        const tag = text(raw.tag, `${prefix}.tag`, problems)
        const min = raw.minCredits === undefined ? undefined : credits(raw.minCredits, `${prefix}.minCredits`, problems)
        const max = raw.maxCredits === undefined ? undefined : credits(raw.maxCredits, `${prefix}.maxCredits`, problems)
        if (min === undefined && max === undefined) {
          problems.push({ field: prefix, reason: '需要 minCredits 或 maxCredits' })
        }
        if (typeof min === 'number' && typeof max === 'number' && min > max) {
          problems.push({ field: prefix, reason: 'minCredits 不可大於 maxCredits' })
        }
        if (tag) {
          if (seen.has(tag)) problems.push({ field: `${prefix}.tag`, reason: '重複的 tag 規則' })
          seen.add(tag)
          if (typeof min === 'number' || typeof max === 'number') {
            items.push({
              tag,
              ...(typeof min === 'number' ? { minCredits: min } : {}),
              ...(typeof max === 'number' ? { maxCredits: max } : {}),
            })
          }
        }
      })
      advanced.tagRules = items
    }
  }

  if (value.requirements !== undefined) {
    if (!Array.isArray(value.requirements)) {
      problems.push({ field: 'advanced.requirements', reason: '必須是陣列' })
    } else if (value.requirements.length > 100) {
      problems.push({ field: 'advanced.requirements', reason: '最多 100 項' })
    } else {
      const items: RuleRequirement[] = []
      const ids = new Set<string>()
      value.requirements.forEach((raw, index) => {
        const prefix = `advanced.requirements[${index}]`
        if (!isRecord(raw)) {
          problems.push({ field: prefix, reason: '必須是物件' })
          return
        }
        const id = text(raw.id, `${prefix}.id`, problems)
        const label = text(raw.label, `${prefix}.label`, problems)
        const courses = stringList(raw.courses, `${prefix}.courses`, problems, { unique: true })
        if (!courses || courses.length === 0) {
          problems.push({ field: `${prefix}.courses`, reason: '至少需要一門課' })
        }
        let aliases: Record<string, string[]> | undefined
        if (raw.aliases !== undefined) {
          if (!isRecord(raw.aliases)) {
            problems.push({ field: `${prefix}.aliases`, reason: '必須是物件（課程 → 替代名稱陣列）' })
          } else if (Object.keys(raw.aliases).length > 100) {
            problems.push({ field: `${prefix}.aliases`, reason: '最多 100 組替代名稱' })
          } else {
            aliases = {}
            for (const [courseKey, rawAliases] of Object.entries(raw.aliases)) {
              const parsedAliases = stringList(rawAliases, `${prefix}.aliases.${courseKey}`, problems, { unique: true, max: 20 })
              if (parsedAliases && parsedAliases.length > 0) aliases[courseKey] = parsedAliases
            }
          }
        }
        let chooseAtLeast: number | undefined
        if (raw.chooseAtLeast !== undefined) {
          if (typeof raw.chooseAtLeast !== 'number' || !Number.isInteger(raw.chooseAtLeast) || raw.chooseAtLeast < 1) {
            problems.push({ field: `${prefix}.chooseAtLeast`, reason: '必須是大於 0 的整數' })
          } else if (courses && raw.chooseAtLeast > courses.length) {
            problems.push({ field: `${prefix}.chooseAtLeast`, reason: '不可大於 courses 數量' })
          } else {
            chooseAtLeast = raw.chooseAtLeast
          }
        }
        if (id) {
          if (ids.has(id)) problems.push({ field: `${prefix}.id`, reason: '重複的 id' })
          ids.add(id)
        }
        if (id && label && courses && courses.length > 0) {
          items.push({
            id,
            label,
            courses,
            ...(chooseAtLeast !== undefined ? { chooseAtLeast } : {}),
            ...(aliases && Object.keys(aliases).length > 0 ? { aliases } : {}),
          })
        }
      })
      advanced.requirements = items
    }
  }

  if (value.derive !== undefined) {
    if (!Array.isArray(value.derive)) {
      problems.push({ field: 'advanced.derive', reason: '必須是陣列' })
    } else if (value.derive.length > 100) {
      problems.push({ field: 'advanced.derive', reason: '最多 100 項' })
    } else {
      const items: RuleDeriveEntry[] = []
      value.derive.forEach((raw, index) => {
        const prefix = `advanced.derive[${index}]`
        if (!isRecord(raw)) {
          problems.push({ field: prefix, reason: '必須是物件' })
          return
        }
        const checklistId = text(raw.checklistId, `${prefix}.checklistId`, problems)
        if (checklistId && !checklistIds.has(checklistId)) {
          problems.push({ field: `${prefix}.checklistId`, reason: `找不到 checklist 項目 ${checklistId}` })
        }
        const rule = parseDeriveRule(raw.rule, `${prefix}.rule`, problems)
        if (checklistId && rule && checklistIds.has(checklistId)) items.push({ checklistId, rule })
      })
      advanced.derive = items
    }
  }

  if (value.termCredits !== undefined) {
    if (!isRecord(value.termCredits)) {
      problems.push({ field: 'advanced.termCredits', reason: '必須是物件' })
    } else {
      const termCredits: { min?: number; max?: number } = {}
      for (const key of Object.keys(value.termCredits)) {
        if (key !== 'min' && key !== 'max') {
          problems.push({ field: `advanced.termCredits.${key}`, reason: '只允許 min／max' })
        }
      }
      if (value.termCredits.min !== undefined) {
        const min = credits(value.termCredits.min, 'advanced.termCredits.min', problems)
        if (min !== null) termCredits.min = min
      }
      if (value.termCredits.max !== undefined) {
        const max = credits(value.termCredits.max, 'advanced.termCredits.max', problems)
        if (max !== null) termCredits.max = max
      }
      if (termCredits.min !== undefined && termCredits.max !== undefined && termCredits.min > termCredits.max) {
        problems.push({ field: 'advanced.termCredits', reason: 'min 不可大於 max' })
      }
      advanced.termCredits = termCredits
    }
  }

  return advanced
}

function parseDeriveRule(value: unknown, field: string, problems: RuleProblem[]): DeriveRule | null {
  if (!isRecord(value)) {
    problems.push({ field, reason: '必須是物件' })
    return null
  }
  const type = value.type
  if (
    type !== 'exists' &&
    type !== 'semesterCount' &&
    type !== 'count' &&
    type !== 'tagCredits' &&
    type !== 'credits'
  ) {
    problems.push({ field: `${field}.type`, reason: '只支援 exists／semesterCount／count／tagCredits／credits' })
    return null
  }
  const tag = text(value.tag, `${field}.tag`, problems, true)
  const parseMin = (raw: unknown, name: string, integer = false): number | null => {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < (integer ? 1 : 0)) {
      problems.push({ field: `${field}.${name}`, reason: integer ? '必須是大於 0 的整數' : '必須是大於等於 0 的數字' })
      return null
    }
    if (integer && !Number.isInteger(raw)) {
      problems.push({ field: `${field}.${name}`, reason: '必須是整數' })
      return null
    }
    return raw
  }
  if (type === 'exists') {
    const match = parseMatch(value.match, `${field}.match`, problems)
    const outcome = text(value.outcome, `${field}.outcome`, problems, true)
    const status = text(value.status, `${field}.status`, problems, true)
    if (!match) return null
    return { type, match, ...(outcome ? { outcome } : {}), ...(status ? { status } : {}) }
  }
  if (type === 'semesterCount' || type === 'count') {
    const min = parseMin(value.min, 'min', true)
    const match = value.match === undefined ? undefined : parseMatch(value.match, `${field}.match`, problems)
    if (!tag && !match) problems.push({ field, reason: `${type} 需要 tag 或 match` })
    if (min === null) return null
    return { type, ...(tag ? { tag } : {}), ...(match ? { match } : {}), min }
  }
  if (type === 'tagCredits') {
    if (!tag) problems.push({ field: `${field}.tag`, reason: '必填' })
    const minCredits = credits(value.minCredits, `${field}.minCredits`, problems)
    if (!tag || minCredits === null) return null
    return { type, tag, minCredits }
  }
  const match = value.match === undefined ? undefined : parseMatch(value.match, `${field}.match`, problems)
  if (!tag && !match) problems.push({ field, reason: 'credits 需要 tag 或 match' })
  const minCredits = credits(value.minCredits, `${field}.minCredits`, problems)
  if (minCredits === null) return null
  return { type: 'credits', ...(tag ? { tag } : {}), ...(match ? { match } : {}), minCredits }
}

export function validateRule(value: unknown): RuleValidation {
  const problems: RuleProblem[] = []
  if (!isRecord(value)) return { ok: false, problems: [{ field: '', reason: '規則必須是 JSON 物件' }] }

  const allowedTop = new Set([
    'schemaVersion',
    'name',
    'school',
    'totalCredits',
    'passingScore',
    'typeMap',
    'categories',
    'checklist',
    'advanced',
  ])
  for (const key of Object.keys(value)) {
    if (!allowedTop.has(key)) problems.push({ field: key, reason: '不支援的欄位' })
  }
  if (value.schemaVersion !== undefined && value.schemaVersion !== RULE_SCHEMA_VERSION) {
    problems.push({ field: 'schemaVersion', reason: `schemaVersion 必須是 ${RULE_SCHEMA_VERSION}` })
  }
  const name = text(value.name, 'name', problems)
  const school = text(value.school, 'school', problems, true)
  const totalCredits = credits(value.totalCredits, 'totalCredits', problems)
  if (value.passingScore === undefined) {
    problems.push({ field: 'passingScore', reason: '必填（0–100 的及格分數）' })
  }
  let passingScore = DEFAULT_PASSING_SCORE
  if (typeof value.passingScore !== 'number' || !Number.isFinite(value.passingScore) || value.passingScore < 0 || value.passingScore > 100) {
    problems.push({ field: 'passingScore', reason: '必須是 0–100 的數字' })
  } else {
    passingScore = Math.round(value.passingScore * 10) / 10
  }

  const categories: RuleCategory[] = []
  const categoryIds = new Set<string>()
  if (!Array.isArray(value.categories)) {
    problems.push({ field: 'categories', reason: '必須是陣列' })
  } else if (value.categories.length === 0) {
    problems.push({ field: 'categories', reason: '至少需要一個分類' })
  } else if (value.categories.length > 100) {
    problems.push({ field: 'categories', reason: '最多 100 個分類' })
  } else {
    const names = new Set<string>()
    value.categories.forEach((raw, index) => {
      const prefix = `categories[${index}]`
      if (!isRecord(raw)) {
        problems.push({ field: prefix, reason: '必須是物件' })
        return
      }
      for (const key of Object.keys(raw)) {
        if (!['id', 'name', 'minCredits', 'maxCredits', 'courses', 'note', 'source'].includes(key)) {
          problems.push({ field: `${prefix}.${key}`, reason: '不支援的欄位' })
        }
      }
      const id = text(raw.id, `${prefix}.id`, problems)
      const catName = text(raw.name, `${prefix}.name`, problems)
      const minCredits = credits(raw.minCredits, `${prefix}.minCredits`, problems)
      let maxCredits: number | null | undefined
      if (raw.maxCredits !== undefined && raw.maxCredits !== null) {
        maxCredits = credits(raw.maxCredits, `${prefix}.maxCredits`, problems)
        if (maxCredits !== null && minCredits !== null && maxCredits < minCredits) {
          problems.push({ field: `${prefix}.maxCredits`, reason: '不可小於 minCredits' })
        }
      }
      const courses = stringList(raw.courses, `${prefix}.courses`, problems, { unique: true })
      const note = text(raw.note, `${prefix}.note`, problems, true)
      const source = text(raw.source, `${prefix}.source`, problems, true)
      if (id) {
        if (categoryIds.has(id)) problems.push({ field: `${prefix}.id`, reason: '重複的 id' })
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) problems.push({ field: `${prefix}.id`, reason: '只允許英數字、底線與連字號' })
        categoryIds.add(id)
      }
      if (catName) {
        if (names.has(catName)) problems.push({ field: `${prefix}.name`, reason: '重複的名稱' })
        names.add(catName)
      }
      if (id && catName && minCredits !== null) {
        categories.push({
          id,
          name: catName,
          minCredits,
          ...(maxCredits !== undefined && maxCredits !== null ? { maxCredits } : {}),
          ...(courses ? { courses } : {}),
          ...(note ? { note } : {}),
          ...(source ? { source } : {}),
        })
      }
    })
  }

  const checklist: RuleChecklistItem[] = []
  const checklistIds = new Set<string>()
  if (!Array.isArray(value.checklist)) {
    problems.push({ field: 'checklist', reason: '必須是陣列' })
  } else if (value.checklist.length > 100) {
    problems.push({ field: 'checklist', reason: '最多 100 項' })
  } else {
    value.checklist.forEach((raw, index) => {
      const prefix = `checklist[${index}]`
      if (!isRecord(raw)) {
        problems.push({ field: prefix, reason: '必須是物件' })
        return
      }
      for (const key of Object.keys(raw)) {
        if (!['id', 'label', 'note', 'source'].includes(key)) {
          problems.push({ field: `${prefix}.${key}`, reason: '不支援的欄位' })
        }
      }
      const id = text(raw.id, `${prefix}.id`, problems)
      const label = text(raw.label, `${prefix}.label`, problems)
      const note = text(raw.note, `${prefix}.note`, problems, true)
      const source = text(raw.source, `${prefix}.source`, problems, true)
      if (id) {
        if (checklistIds.has(id)) problems.push({ field: `${prefix}.id`, reason: '重複的 id' })
        if (!/^[A-Za-z0-9_-]{1,60}$/.test(id)) problems.push({ field: `${prefix}.id`, reason: '只允許英數字、底線與連字號' })
        checklistIds.add(id)
      }
      if (id && label) {
        checklist.push({
          id,
          label,
          ...(note ? { note } : {}),
          ...(source ? { source } : {}),
        })
      }
    })
  }

  const typeMap: Record<string, string> = {}
  if (!isRecord(value.typeMap)) {
    problems.push({ field: 'typeMap', reason: '必須是物件' })
  } else {
    const entries = Object.entries(value.typeMap)
    if (entries.length > 100) problems.push({ field: 'typeMap', reason: '最多 100 項' })
    entries.forEach(([key, raw]) => {
      if (!key.trim()) {
        problems.push({ field: 'typeMap', reason: '鍵不可空白' })
        return
      }
      if (typeof raw !== 'string' || !categoryIds.has(raw)) {
        problems.push({ field: `typeMap.${key}`, reason: `分類 ${String(raw)} 不存在` })
        return
      }
      typeMap[key.trim()] = raw
    })
  }

  const advanced = parseAdvanced(value.advanced, categoryIds, checklistIds, problems)

  if (problems.length > 0 || !name || totalCredits === null) {
    return { ok: false, problems }
  }
  const rule: RuleDefinition = {
    schemaVersion: RULE_SCHEMA_VERSION,
    name,
    school: school ?? null,
    totalCredits,
    passingScore,
    typeMap,
    categories,
    checklist,
    ...(advanced && Object.keys(advanced).length > 0 ? { advanced } : {}),
  }
  return { ok: true, rule }
}

/** 計算「進階設定 N 項」：所有進階陣列長度與 termCredits 加總。 */
export function advancedSettingCount(rule: Pick<RuleDefinition, 'advanced'>): number {
  const advanced = rule.advanced
  if (!advanced) return 0
  let count = 0
  count += advanced.priority?.length ?? 0
  count += advanced.subCategories?.length ?? 0
  count += advanced.caps?.length ?? 0
  count += advanced.classify?.length ?? 0
  count += advanced.exclude?.length ?? 0
  count += advanced.tagRules?.length ?? 0
  count += advanced.requirements?.length ?? 0
  count += advanced.derive?.length ?? 0
  if (advanced.termCredits && (advanced.termCredits.min !== undefined || advanced.termCredits.max !== undefined)) count += 1
  return count
}
