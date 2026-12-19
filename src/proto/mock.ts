// 原型假資料（S9 前的可點原型，不接 API）。
// 形狀刻意用學生語言：只關心「已修／應修／還差」，不暴露 rule id／state 機制。
export interface ProtoGap {
  id: string
  name: string
  done: number
  need: number
}

export interface ProtoPending {
  id: string
  name: string
  hint: string
}

export interface ProtoSlot {
  weekday: number
  periods: string
  room: string | null
}

export interface ProtoCourse {
  code: string
  name: string
  teachers: string[]
  slots: ProtoSlot[]
  credits: number
  tag: string
}

export interface ProtoRecord {
  code: string
  name: string
  credits: number
  grade: string
}

export const PROTO_TOTAL_DONE = 96
export const PROTO_TOTAL_NEED = 128

export const PROTO_GAPS: readonly ProtoGap[] = [
  { id: 'g-major', name: '系內選修', done: 12, need: 18 },
  { id: 'g-ge', name: '通識', done: 8, need: 10 },
  { id: 'g-english', name: '英文畢業門檻', done: 0, need: 1 },
]

export const PROTO_MET_NOTE = '必修、共同教育、總學分以外的要求都達成了'

export const PROTO_PENDING: readonly ProtoPending[] = [
  { id: 'p-eng', name: '英文畢業門檻', hint: '多益成績單已繳交，待系辦確認' },
]

const SLOT = (weekday: number, periods: string, room: string | null = null): ProtoSlot => ({
  weekday,
  periods,
  room,
})

export const PROTO_CATALOG: readonly ProtoCourse[] = [
  { code: 'B5703N54', name: '軟體工程', teachers: ['張志明'], slots: [SLOT(2, '3–4', 'E101')], credits: 3, tag: '系內選修' },
  { code: 'B5703N54', name: '軟體工程', teachers: ['李美玲'], slots: [SLOT(4, '5–6', 'E205')], credits: 3, tag: '系內選修' },
  { code: 'B57031A2', name: '計算機網路', teachers: ['王大同'], slots: [SLOT(1, '2–4', 'E102')], credits: 3, tag: '系內選修' },
  { code: 'B57032B8', name: '資料庫系統', teachers: ['陳怡君'], slots: [SLOT(3, '3–4', 'E103')], credits: 3, tag: '系內選修' },
  { code: 'B5704C10', name: '人工智慧導論', teachers: ['林建國'], slots: [SLOT(5, '2–4', null)], credits: 3, tag: '系內選修' },
  { code: 'B00012GE', name: '海洋科學概論', teachers: ['黃海洋'], slots: [SLOT(2, '7–8', 'B201')], credits: 2, tag: '通識' },
  { code: 'B5703M97', name: '微積分（上）', teachers: ['劉數'], slots: [SLOT(1, '5–6', 'A301'), SLOT(3, '5–6', 'A301')], credits: 3, tag: '必修' },
]

const WEEKDAY = ['', '一', '二', '三', '四', '五', '六', '日']

export function slotLabel(slot: ProtoSlot): string {
  const room = slot.room ? `／${slot.room}` : ''
  return `週${WEEKDAY[slot.weekday] ?? slot.weekday} ${slot.periods}${room}`
}

export const PROTO_RECORDS: Readonly<Record<string, readonly ProtoRecord[]>> = {
  '115-1': [
    { code: 'B5703N01', name: '程式設計', credits: 3, grade: 'A' },
    { code: 'B5703M97', name: '微積分（上）', credits: 3, grade: 'B+' },
    { code: 'B57020C3', name: '普通物理', credits: 3, grade: 'A-' },
    { code: 'B00001GE', name: '國文', credits: 2, grade: 'A' },
  ],
  '114-2': [
    { code: 'B57010D1', name: '計算機概論', credits: 3, grade: 'A' },
    { code: 'B57010D2', name: '離散數學', credits: 3, grade: 'B' },
    { code: 'B00002GE', name: '英文（一）', credits: 2, grade: 'B+' },
  ],
}
