// 三份 AI 提示詞：產生規則、轉換成績單、分類課程。
// AI 只產生草案，系統負責驗證、預覽、匯入；畫面需標示「AI 產生，未經官方驗證」。
import { buildImportPrompt } from './prompt'
import type { RuleDefinition } from '../rules/types'

export const AI_UNVERIFIED_LABEL = 'AI 產生，未經官方驗證'

const RULE_EXAMPLE = `{
  "schemaVersion": "2.0",
  "name": "範例學系 115 入學 學士班",
  "school": "範例大學",
  "totalCredits": 128,
  "passingScore": 60,
  "typeMap": { "必修": "REQ", "通識": "CE", "選修": "ELE" },
  "categories": [
    { "id": "CE", "name": "共同教育", "minCredits": 32 },
    { "id": "REQ", "name": "專業必修", "minCredits": 50, "courses": ["微積分", "程式設計"] },
    { "id": "ELE", "name": "選修", "minCredits": 46, "maxCredits": 70 }
  ],
  "checklist": [
    { "id": "english", "label": "英文畢業門檻" },
    { "id": "swim", "label": "游泳課程" }
  ],
  "advanced": {
    "priority": ["CE", "REQ", "ELE"],
    "subCategories": [
      { "id": "core", "name": "核心選修", "parent": "ELE", "minCredits": 12, "courses": ["演算法", "作業系統"] }
    ],
    "caps": [
      { "scope": "category", "id": "ELE", "maxCredits": 60, "overflowTo": "OTHER" }
    ],
    "classify": [
      { "match": { "nameContains": "通識" }, "to": "CE", "tags": ["general"] },
      { "match": { "codePrefix": "D01" }, "to": "ELE", "tags": ["department"] }
    ],
    "exclude": [{ "nameContains": "軍訓" }],
    "tagRules": [{ "tag": "core", "minCredits": 12 }],
    "requirements": [
      { "id": "required", "label": "指定必修", "courses": ["微積分", "程式設計"], "chooseAtLeast": 2 }
    ],
    "derive": [
      { "checklistId": "swim", "rule": { "type": "exists", "match": { "nameContains": "游泳" } } }
    ],
    "termCredits": { "min": 15, "max": 27 }
  }
}`

export interface RulePromptContext {
  school?: string | null
  department?: string | null
  entryYear?: string | number | null
  notes?: string | null
}

export function buildRuleGenerationPrompt(context: RulePromptContext = {}): string {
  return [
    '你是大學畢業學分檢核規則的整理助手。請依我提供的修業規定或課程表，產生一份規則 JSON。',
    '',
    `學校：${context.school ?? '（未指定）'}`,
    `系所：${context.department ?? '（未指定）'}`,
    `入學年度：${context.entryYear ?? '（未指定）'}`,
    context.notes ? `補充說明：${context.notes}` : '',
    '',
    '規則：',
    '- 只輸出一個 JSON code block，不要輸出程式碼或解釋。',
    '- schemaVersion 必須是 "2.0"。',
    '- 基本欄位：name、school、totalCredits、passingScore（0–100）、typeMap、categories、checklist。',
    '- categories 每項有 id、name、minCredits，可選 maxCredits、courses（課名或課號）、note。',
    '- 進階欄位全部放在 advanced，可省略；只能使用下列欄位：',
    '  priority、subCategories、caps、classify、exclude、tagRules、requirements、derive、termCredits。',
    '- 比對只允許欄位：code、codePrefix、name、namePrefix、nameContains、attr。',
    '  attr 格式為 key:value，key 只允許 outcome、type、status、term、grade、tag、code、primaryArea、secondaryArea、requirementKind、department。',
    '- 不允許 regex、萬用字元或任何程式碼；不確定的規則請略過或標在 checklist note，不要猜。',
    '- 分類 id 只能使用 categories 內定義的 id；所有參照（to、overflowTo、parent）也必須存在。',
    '- derive 的 rule.type 只允許 exists、semesterCount、count、tagCredits、credits。',
    '- 學分與門檻請依文件原文填寫；無法確認時不要自行編造。',
    '',
    '格式範例：',
    '```json',
    RULE_EXAMPLE,
    '```',
  ]
    .filter((line) => line !== '')
    .join('\n')
}

export interface TranscriptPromptContext {
  school?: string | null
  term?: string | null
}

export function buildTranscriptPrompt(context: TranscriptPromptContext = {}): string {
  return buildImportPrompt({ kind: 'records', school: context.school, term: context.term })
}

export interface ClassificationPromptContext {
  rule: Pick<RuleDefinition, 'name' | 'categories' | 'advanced'> & { typeMap?: Record<string, string> }
  courses: ReadonlyArray<{
    key: string
    code?: string | null
    name: string
    credits?: number | null
    type?: string | null
    term?: string | null
    status?: string | null
    outcome?: string | null
  }>
}

export function buildClassificationPrompt(context: ClassificationPromptContext): string {
  const categories = context.rule.categories
  const categoryName = new Map(categories.map((category) => [category.id, category.name]))
  const advanced = context.rule.advanced
  const subCategories = advanced?.subCategories ?? []
  const classifyHints = advanced?.classify ?? []

  const categoryLines = categories.map((category) => {
    const details = [`${category.id}｜${category.name}`]
    details.push(category.minCredits > 0 ? `至少 ${category.minCredits} 學分` : '無最低學分')
    if (typeof category.maxCredits === 'number') details.push(`至多 ${category.maxCredits} 學分`)
    if (category.courses?.length) details.push(`限定課程：${category.courses.join('、')}`)
    if (category.note) details.push(category.note)
    return `- ${details.join('｜')}`
  })

  const typeMapLines = Object.entries(context.rule.typeMap ?? {}).map(
    ([type, categoryId]) => `- ${type} → ${categoryId}（${categoryName.get(categoryId) ?? categoryId}）`,
  )

  const subCategoryLines = subCategories.map((sub) => {
    const details = [
      `${sub.id}｜${sub.name}`,
      `父分類 ${sub.parent}（${categoryName.get(sub.parent) ?? sub.parent}）`,
    ]
    details.push(sub.minCredits > 0 ? `至少 ${sub.minCredits} 學分` : '無最低學分')
    if (typeof sub.maxCredits === 'number') details.push(`至多 ${sub.maxCredits} 學分`)
    if (sub.tags?.length) details.push(`標籤：${sub.tags.join('、')}`)
    if (sub.courses?.length) details.push(`限定課程：${sub.courses.join('、')}`)
    if (sub.note) details.push(sub.note)
    return `- ${details.join('｜')}`
  })

  // 標籤字典：先讓與子分類同名（id）的標籤取得子分類名稱，再補上規則其他位置出現的標籤。
  const tagLabels = new Map<string, string>()
  for (const sub of subCategories) {
    for (const tag of sub.tags ?? []) {
      if (tag === sub.id) tagLabels.set(tag, sub.name)
    }
  }
  for (const sub of subCategories) {
    for (const tag of sub.tags ?? []) {
      if (!tagLabels.has(tag)) tagLabels.set(tag, sub.name)
    }
  }
  for (const entry of classifyHints) {
    for (const tag of entry.tags ?? []) {
      if (!tagLabels.has(tag)) tagLabels.set(tag, tag)
    }
  }
  for (const tagRule of advanced?.tagRules ?? []) {
    if (!tagLabels.has(tagRule.tag)) tagLabels.set(tagRule.tag, tagRule.tag)
  }
  for (const cap of advanced?.caps ?? []) {
    if (cap.scope === 'tag' && !tagLabels.has(cap.id)) tagLabels.set(cap.id, cap.id)
  }
  for (const derive of advanced?.derive ?? []) {
    const tag = (derive.rule as { tag?: unknown }).tag
    if (typeof tag === 'string' && !tagLabels.has(tag)) tagLabels.set(tag, tag)
  }
  const tagLines = [...tagLabels.entries()].map(([tag, label]) => `- ${tag}${label === tag ? '' : `（${label}）`}`)

  const tagRuleLines = (advanced?.tagRules ?? []).map((tagRule) => {
    const parts: string[] = []
    if (tagRule.minCredits !== undefined) parts.push(`至少 ${tagRule.minCredits} 學分`)
    if (tagRule.maxCredits !== undefined) parts.push(`至多 ${tagRule.maxCredits} 學分`)
    return `- ${tagRule.tag}${tagLabels.has(tagRule.tag) && tagLabels.get(tagRule.tag) !== tagRule.tag ? `（${tagLabels.get(tagRule.tag)}）` : ''}：${parts.join('、') || '無門檻'}`
  })

  const exclude = advanced?.exclude ?? []

  const courseLines = context.courses
    .map((course) => {
      const cells = [
        course.key,
        course.code ?? '（無課號）',
        course.name,
        `${course.credits ?? '?'} 學分`,
      ]
      if (course.type) cells.push(`選別=${course.type}`)
      if (course.term) cells.push(`學期=${course.term}`)
      if (course.status) cells.push(`原始狀態=${course.status}`)
      if (course.outcome) cells.push(`結果=${course.outcome}`)
      return cells.join(' | ')
    })
    .join('\n')

  return [
    `你是課程分類助手。請依「${context.rule.name}」的分類規則，替下列課程選擇「主分類 categoryId」與「子分類／領域標籤 tags」。`,
    '',
    '## 主分類（categoryId 只能填以下 id 或 null）',
    ...(categoryLines.length > 0 ? categoryLines : ['- （此規則沒有主分類，categoryId 一律填 null）']),
    '',
    '## 課程選別預設對應（typeMap）',
    ...(typeMapLines.length > 0 ? typeMapLines : ['- （此規則沒有 typeMap；請依下方分類線索判斷）']),
    '',
    '## 子分類（categoryId 仍填父分類；用 tags 標示子分類，可多個）',
    ...(subCategoryLines.length > 0 ? subCategoryLines : ['- （此規則沒有子分類）']),
    '',
    '## 可用標籤（tags 只能從這裡選；沒有適合或沒把握就給空陣列）',
    ...(tagLines.length > 0 ? tagLines : ['- （此規則沒有可指定標籤）']),
    ...(tagRuleLines.length > 0 ? ['', '## 標籤學分門檻', ...tagRuleLines] : []),
    ...(exclude.length > 0
      ? ['', '## 排除課程（符合者不要分類，categoryId 給 null、tags 給空陣列）', '```json', JSON.stringify(exclude, null, 2), '```']
      : []),
    '',
    '## 分類線索（完整列出，依規則順序；符合 match 條件就分到 to 並加上 tags）',
    classifyHints.length > 0 ? '```json' : '- （此規則沒有分類線索）',
    ...(classifyHints.length > 0 ? [JSON.stringify(classifyHints, null, 2), '```'] : []),
    '',
    '## 待分類課程（key | 課號 | 課名 | 學分 | 其他欄位）',
    courseLines || '（沒有課程）',
    '',
    '## 輸出規則',
    '- 只輸出一個 JSON code block，不要輸出解釋或程式碼。',
    '- 輸出格式：{"schema":"unidays.classify/v1","items":[{"key":"課程key","categoryId":"主分類id 或 null","tags":[]}]}',
    '- categoryId 必須是上方列出的主分類 id；不確定就填 null，不要猜。',
    '- tags 只能用上方「可用標籤」列出的標籤；子分類標籤只在你能判斷課程所屬領域時填寫，不確定就留空。',
    '- key 必須完全複製上方的課程 key。不要新增或省略課程。',
  ].join('\n')
}
