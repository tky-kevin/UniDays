// 學生端顯示用的分類與狀態標籤；DB／API 值不改，只在中文化。
export const CATEGORY_LABEL: Record<string, string> = {
  CE: '共同教育',
  REQ: '系訂必修',
  ELE: '選修',
  required: '必修（舊）',
  elective: '選修（舊）',
  unknown: '未分類',
}

export const RECORD_STATUS_LABEL: Record<string, string> = {
  passed: '已通過',
  failed: '未通過',
  inProgress: '修課中',
  transfer: '抵免',
  waived: '免修',
  excluded: '已排除',
  unknown: '狀態未知',
}

export function categoryLabel(value: string): string {
  return CATEGORY_LABEL[value] ?? value
}

export function recordStatusLabel(value: string): string {
  return RECORD_STATUS_LABEL[value] ?? value
}
