// 規則中文白話渲染：與引擎共用同一份 RuleDefinition schema，用於預覽與基本畫面。
import { advancedSettingCount } from './schema'
import type { RuleDefinition, RuleMatch } from './types'

export interface RuleNarrativeSection {
  heading: string
  lines: string[]
}

export interface RuleNarrative {
  title: string
  subtitle: string
  summary: string[]
  sections: RuleNarrativeSection[]
  advancedCount: number
}

function matchText(match: RuleMatch): string {
  const parts: string[] = []
  if (match.code) parts.push(`課號為「${match.code}」`)
  if (match.codePrefix) parts.push(`課號以「${match.codePrefix}」開頭`)
  if (match.name) parts.push(`課名為「${match.name}」`)
  if (match.namePrefix) parts.push(`課名以「${match.namePrefix}」開頭`)
  if (match.nameContains) parts.push(`課名包含「${match.nameContains}」`)
  if (match.attr) parts.push(`屬性符合「${match.attr}」`)
  return parts.length > 0 ? parts.join('且') : '（未指定條件）'
}

function deriveText(rule: Extract<NonNullable<RuleDefinition['advanced']>['derive'], readonly unknown[]>[number]['rule']): string {
  const target = (match: RuleMatch | undefined, tag: string | undefined) =>
    [tag ? `標籤「${tag}」` : '', match ? `符合「${matchText(match)}」` : ''].filter(Boolean).join('且') || '任意紀錄'
  switch (rule.type) {
    case 'exists':
      return `存在${rule.outcome ? `結果為 ${rule.outcome} ` : ''}${rule.status ? `狀態為 ${rule.status} ` : ''}且${matchText(rule.match)}的課程紀錄`
    case 'semesterCount':
      return `符合「${target(rule.match, rule.tag)}」且已通過的課程分布至少 ${rule.min} 個學期`
    case 'count':
      return `符合「${target(rule.match, rule.tag)}」且已通過的課程至少 ${rule.min} 門`
    case 'tagCredits':
      return `標籤「${rule.tag}」的已通過學分至少 ${rule.minCredits}`
    case 'credits':
      return `符合「${target(rule.match, rule.tag)}」的已通過學分至少 ${rule.minCredits}`
  }
}

export function renderRuleZh(rule: RuleDefinition): RuleNarrative {
  const school = rule.school ?? '未指定學校'
  const sections: RuleNarrativeSection[] = []
  const summary = [
    `總畢業學分至少 ${rule.totalCredits} 學分`,
    `及格分數為 ${rule.passingScore} 分`,
    `共 ${rule.categories.length} 個分類、${rule.checklist.length} 項其他門檻`,
  ]

  const basicLines: string[] = []
  basicLines.push(`總學分：至少 ${rule.totalCredits} 學分。`)
  basicLines.push(`及格標準：成績達 ${rule.passingScore} 分（含）以上視為通過；有數字分數的紀錄一律以本規則判定。`)
  for (const category of rule.categories) {
    const maxText = category.maxCredits !== null && category.maxCredits !== undefined ? `，最多採計 ${category.maxCredits} 學分` : ''
    const coursesText = category.courses && category.courses.length > 0 ? `；指定課程：${category.courses.join('、')}` : ''
    basicLines.push(`分類「${category.name}」：至少 ${category.minCredits} 學分${maxText}${coursesText}${category.note ? `（${category.note}）` : ''}。`)
  }
  sections.push({ heading: '基本學分要求', lines: basicLines })

  const typeEntries = Object.entries(rule.typeMap)
  if (typeEntries.length > 0) {
    sections.push({
      heading: '課程類型對應',
      lines: typeEntries.map(([type, categoryId]) => {
        const category = rule.categories.find((item) => item.id === categoryId)
        return `類型「${type}」→ 分類「${category?.name ?? categoryId}」。`
      }),
    })
  }

  if (rule.checklist.length > 0) {
    sections.push({
      heading: '其他門檻（Checklist）',
      lines: rule.checklist.map((item) => `「${item.label}」${item.note ? `：${item.note}` : ''}。`),
    })
  }

  const advanced = rule.advanced
  const advancedLines: string[] = []
  if (advanced) {
    if (advanced.priority && advanced.priority.length > 0) {
      const names = advanced.priority.map((id) => rule.categories.find((item) => item.id === id)?.name ?? id)
      advancedLines.push(`分類優先序：${names.join(' → ')}。`)
    }
    for (const sub of advanced.subCategories ?? []) {
      const parent = rule.categories.find((item) => item.id === sub.parent)?.name ?? sub.parent
      const minText = sub.minCredits > 0 ? `至少 ${sub.minCredits} 學分` : '無最低學分'
      const maxText = typeof sub.maxCredits === 'number' && sub.maxCredits !== null ? `，至多 ${sub.maxCredits} 學分` : ''
      const courseText = sub.courses?.length ? `，限定課程：${sub.courses.join('、')}` : ''
      const tagText = sub.tags?.length ? `，限標籤：${sub.tags.join('、')}` : ''
      advancedLines.push(`子分類「${sub.name}」屬於「${parent}」：${minText}${maxText}${courseText}${tagText}。`)
    }
    for (const cap of advanced.caps ?? []) {
      const scope = cap.scope === 'category' ? '分類' : '標籤'
      const scopeText = cap.inCategory
        ? `（僅計入分類「${rule.categories.find((item) => item.id === cap.inCategory)?.name ?? cap.inCategory}」時）`
        : ''
      const overflowText = cap.overflowTo
        ? cap.overflowMaxCredits !== undefined && cap.overflowMaxCredits !== null
          ? `，超出部分至多 ${cap.overflowMaxCredits} 學分轉入分類「${cap.overflowTo}」，其餘不計入`
          : `，超出部分轉入分類「${cap.overflowTo}」`
        : '，超出部分不計入'
      advancedLines.push(`${scope}「${cap.id}」${scopeText}最多採計 ${cap.maxCredits} 學分${overflowText}。`)
    }
    for (const entry of advanced.classify ?? []) {
      const category = rule.categories.find((item) => item.id === entry.to)?.name ?? entry.to
      advancedLines.push(
        `若課程${matchText(entry.match)}，分到「${category}」${entry.tags?.length ? `，並加上標籤：${entry.tags.join('、')}` : ''}。`,
      )
    }
    for (const exclude of advanced.exclude ?? []) {
      advancedLines.push(`若課程${matchText(exclude)}，列為排除課程，不計入畢業學分。`)
    }
    for (const tagRule of advanced.tagRules ?? []) {
      const parts: string[] = []
      if (tagRule.minCredits !== undefined) parts.push(`至少 ${tagRule.minCredits}`)
      if (tagRule.maxCredits !== undefined) parts.push(`至多 ${tagRule.maxCredits}`)
      advancedLines.push(`標籤「${tagRule.tag}」的採計學分${parts.join('、')}。`)
    }
    for (const requirement of advanced.requirements ?? []) {
      const countText =
        requirement.chooseAtLeast !== undefined
          ? `至少選 ${requirement.chooseAtLeast} 門`
          : '全部修習'
      advancedLines.push(`門檻「${requirement.label}」：從 ${requirement.courses.join('、')} 中${countText}。`)
      if (requirement.aliases && Object.keys(requirement.aliases).length > 0) {
        const aliasText = Object.entries(requirement.aliases)
          .map(([course, aliases]) => `${course} = ${aliases.join('／')}`)
          .join('；')
        advancedLines.push(`門檻「${requirement.label}」替代識別：${aliasText}。`)
      }
    }
    for (const derive of advanced.derive ?? []) {
      const item = rule.checklist.find((entry) => entry.id === derive.checklistId)
      advancedLines.push(`門檻「${item?.label ?? derive.checklistId}」自動推導：${deriveText(derive.rule)}。`)
    }
    if (advanced.termCredits && (advanced.termCredits.min !== undefined || advanced.termCredits.max !== undefined)) {
      const parts: string[] = []
      if (advanced.termCredits.min !== undefined) parts.push(`至少 ${advanced.termCredits.min}`)
      if (advanced.termCredits.max !== undefined) parts.push(`至多 ${advanced.termCredits.max}`)
      advancedLines.push(`每學期規劃學分${parts.join('、')}。`)
    }
  }
  if (advancedLines.length > 0) {
    sections.push({ heading: '進階設定', lines: advancedLines })
  }

  return {
    title: rule.name,
    subtitle: school,
    summary,
    sections,
    advancedCount: advancedSettingCount(rule),
  }
}

export function renderRuleZhText(rule: RuleDefinition): string {
  const narrative = renderRuleZh(rule)
  return [
    `${narrative.title}（${narrative.subtitle}）`,
    ...narrative.summary.map((line) => `• ${line}`),
    ...narrative.sections.flatMap((section) => ['', `【${section.heading}】`, ...section.lines.map((line) => `• ${line}`)]),
  ].join('\n')
}
