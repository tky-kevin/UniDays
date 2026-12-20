// 課程主檔 requirement_kind 與需求模型領域之間的保守對應。
// 只做已知名稱的推估；對不上回 null，不猜。
export type CourseRequirementKind = 'required' | 'elective' | 'generalEducation'

export function requirementKindForCategory(category: { id: string; name: string }): CourseRequirementKind | null {
  const text = `${category.id} ${category.name}`
  if (/通識|共同教育|general/i.test(text)) return 'generalEducation'
  if (/必修|required/i.test(text)) return 'required'
  if (/選修|elective/i.test(text)) return 'elective'
  return null
}

/** 課程主檔 requirement_kind → 預設模型常見領域 ID；認不得就回 unknown。 */
export function categoryForRequirementKind(kind: string | null | undefined): string {
  if (kind === 'generalEducation') return 'CE'
  if (kind === 'required') return 'REQ'
  if (kind === 'elective') return 'ELE'
  return 'unknown'
}
