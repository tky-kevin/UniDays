// 學生紀錄顯示用的分類與狀態文字；DB 與 API 值不變，只在 UI 轉換。
export const CATEGORY_LABEL: Record<string, string> = {
  CE: '共同教育',
  REQ: '專業必修',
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
  unknown: '待確認',
}

// 全站統一的低飽和 Morandi 語意色；不使用刺眼的高彩度紅綠燈。
const CATEGORY_TONE: Record<string, string> = {
  CE: 'bg-info-soft text-info-foreground',
  REQ: 'bg-success-soft text-success-foreground',
  ELE: 'bg-warning-soft text-warning-foreground',
  required: 'bg-success-soft text-success-foreground',
  elective: 'bg-warning-soft text-warning-foreground',
  unknown: 'bg-muted text-muted-foreground',
}

const STATUS_TONE: Record<string, string> = {
  passed: 'bg-success-soft text-success-foreground',
  failed: 'bg-destructive/10 text-destructive',
  inProgress: 'bg-info-soft text-info-foreground',
  transfer: 'bg-warning-soft text-warning-foreground',
  waived: 'bg-warning-soft text-warning-foreground',
  excluded: 'bg-muted text-muted-foreground',
  unknown: 'bg-muted text-muted-foreground',
}

export function categoryLabel(value: string): string {
  return CATEGORY_LABEL[value] ?? value
}

export function recordStatusLabel(value: string): string {
  return RECORD_STATUS_LABEL[value] ?? value
}

export function categoryToneClass(value: string): string {
  return CATEGORY_TONE[value] ?? CATEGORY_TONE.unknown
}

export function recordStatusToneClass(value: string): string {
  return STATUS_TONE[value] ?? STATUS_TONE.unknown
}
