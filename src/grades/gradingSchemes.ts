// 成績計算的計分規定範本：不綁定特定學校，可切換常見制度或建立自訂。
// bands 只負責「分數 → 等第／績點」對照；及格線一律由目前套用規則的 passingScore 決定。
export interface GradeBand {
  min: number
  max: number
  letter: string
  label: string
  /** 等第對應的績點（例如 A = 4.0、B = 3.0）；純對照，不決定及格。 */
  points: number
}

export interface GradingScheme {
  id: string
  name: string
  description: string
  maxScore: number
  bands: GradeBand[]
  /** 內建常見範本；自訂範本為 false／undefined。 */
  builtin?: boolean
}

export const DEFAULT_GRADING_SCHEME: GradingScheme = {
  id: 'generic-60',
  name: '通用百分制等第對照',
  description: '台灣多數大學常見的百分制等第：80／70／60 分分別對應 A／B／C；及格與否由畢業規則決定。',
  maxScore: 100,
  bands: [
    { min: 80, max: 100, letter: 'A', label: 'A', points: 4 },
    { min: 70, max: 79, letter: 'B', label: 'B', points: 3 },
    { min: 60, max: 69, letter: 'C', label: 'C', points: 2 },
    { min: 0, max: 59, letter: 'F', label: 'F', points: 0 },
  ],
  builtin: true,
}

export const GRADING_SCHEME_PRESETS: readonly GradingScheme[] = [
  DEFAULT_GRADING_SCHEME,
  {
    id: 'strict-70',
    name: '嚴格等第對照（80／70／60）',
    description: '部分研究所或嚴格評分制度；等第門檻仍為 80／70／60 分，實際及格分數由畢業規則決定。',
    maxScore: 100,
    bands: [
      { min: 80, max: 100, letter: 'A', label: 'A', points: 4 },
      { min: 70, max: 79, letter: 'B', label: 'B', points: 3 },
      { min: 60, max: 69, letter: 'C', label: 'C', points: 2 },
      { min: 0, max: 59, letter: 'F', label: 'F', points: 0 },
    ],
    builtin: true,
  },
  {
    id: 'us-letter-90',
    name: '美式等第制（90 分 A）',
    description: '美式常見等第：90 分以上 A、80 分 B、70 分 C、60 分 D、未滿 60 分 F。',
    maxScore: 100,
    bands: [
      { min: 90, max: 100, letter: 'A', label: 'A', points: 4 },
      { min: 80, max: 89, letter: 'B', label: 'B', points: 3 },
      { min: 70, max: 79, letter: 'C', label: 'C', points: 2 },
      { min: 60, max: 69, letter: 'D', label: 'D', points: 1 },
      { min: 0, max: 59, letter: 'F', label: 'F', points: 0 },
    ],
    builtin: true,
  },
  {
    id: 'plus-minus-90',
    name: '細分等第制（A+ 90 分以上）',
    description: '常見的 Plus／Minus 等第換算，適合需要較細等第與績點標示的學校。',
    maxScore: 100,
    bands: [
      { min: 90, max: 100, letter: 'A+', label: 'A+', points: 4.3 },
      { min: 85, max: 89, letter: 'A', label: 'A', points: 4 },
      { min: 80, max: 84, letter: 'B+', label: 'B+', points: 3.3 },
      { min: 75, max: 79, letter: 'B', label: 'B', points: 3 },
      { min: 70, max: 74, letter: 'C+', label: 'C+', points: 2.3 },
      { min: 60, max: 69, letter: 'C', label: 'C', points: 2 },
      { min: 0, max: 59, letter: 'F', label: 'F', points: 0 },
    ],
    builtin: true,
  },
]

export function cloneGradingScheme(scheme: GradingScheme): GradingScheme {
  return {
    ...scheme,
    bands: scheme.bands.map((band) => ({ ...band })),
  }
}

export function schemeNotes(scheme: GradingScheme): string[] {
  return [
    `此計分規定只用於分數換算等第與績點（滿分 ${scheme.maxScore} 分）`,
    '及格與取得學分依目前套用畢業規則的 passingScore 判定，不在計分規定中另設及格線',
    '不及格科目仍計入平均（僅不計入取得學分）',
    '預估分數（修課中／規劃中）與排除科目不計入平均、取得學分與統計',
  ]
}

export function validateGradingScheme(scheme: GradingScheme): string[] {
  const problems: string[] = []
  if (scheme.name.trim() === '') problems.push('請填寫範本名稱。')
  if (!Number.isFinite(scheme.maxScore) || scheme.maxScore <= 0) problems.push('滿分必須是正數。')
  if (scheme.bands.length === 0) problems.push('至少需要一個等第級距。')
  const seen = new Set<string>()
  scheme.bands.forEach((band, index) => {
    const label = band.label.trim()
    if (label === '') problems.push(`第 ${index + 1} 個等第缺少名稱。`)
    else if (seen.has(label)) problems.push(`等第名稱「${label}」重複。`)
    seen.add(label)
    if (!Number.isFinite(band.min) || !Number.isFinite(band.max)) {
      problems.push(`等第「${label || index + 1}」的分數必須是數字。`)
      return
    }
    if (band.min < 0 || band.max > scheme.maxScore || band.min > band.max) {
      problems.push(`等第「${label || index + 1}」的分數範圍需在 0–${scheme.maxScore} 內且最低分不可高於最高分。`)
    }
    if (typeof band.points !== 'number' || !Number.isFinite(band.points) || band.points < 0 || band.points > 5) {
      problems.push(`等第「${label || index + 1}」的績點必須是 0–5 的數字。`)
    }
  })
  return problems
}

let customSequence = 0

export function newCustomSchemeId(): string {
  customSequence += 1
  return `custom-${Date.now().toString(36)}-${customSequence}`
}

const STORAGE_KEY = 'unidays-grading-schemes'

export interface GradingSchemeState {
  custom: GradingScheme[]
  selected: GradingScheme
}

const LEGACY_POINTS: Record<string, number> = {
  'a+': 4.3,
  a: 4,
  'b+': 3.3,
  b: 3,
  'c+': 2.3,
  c: 2,
  d: 1,
  f: 0,
}

function fallbackPoints(letter: string | null, label: string): number {
  return LEGACY_POINTS[(letter ?? label).trim().toLowerCase()] ?? (LEGACY_POINTS[label.trim().toLowerCase()] ?? 0)
}

/** 舊版 localStorage 或偏好設定的 passScore 直接忽略，bands 缺 points 時以常見對照補上。 */
function migrateScheme(raw: Record<string, unknown>): GradingScheme | null {
  const maxScore = typeof raw.maxScore === 'number' ? raw.maxScore : 100
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || !Array.isArray(raw.bands)) return null
  const bands: GradeBand[] = []
  for (const entry of raw.bands) {
    if (typeof entry !== 'object' || entry === null) return null
    const band = entry as Record<string, unknown>
    if (
      typeof band.min !== 'number' ||
      typeof band.max !== 'number' ||
      typeof band.letter !== 'string' ||
      typeof band.label !== 'string'
    ) {
      return null
    }
    bands.push({
      min: band.min,
      max: band.max,
      letter: band.letter,
      label: band.label,
      points: typeof band.points === 'number' && Number.isFinite(band.points) ? band.points : fallbackPoints(band.letter, band.label),
    })
  }
  return {
    id: raw.id,
    name: raw.name,
    description: typeof raw.description === 'string' ? raw.description : '',
    maxScore,
    bands,
    ...(raw.builtin === true ? { builtin: true } : {}),
  }
}

/** 將伺服器回傳的 { selectedId, custom } 正規化，無效資料回 null。 */
export function normalizeGradingSchemeState(value: unknown): GradingSchemeState | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.selectedId !== 'string') return null
  const customRaw = Array.isArray(record.custom) ? record.custom : []
  const custom: GradingScheme[] = []
  for (const entry of customRaw) {
    if (typeof entry !== 'object' || entry === null) continue
    const migrated = migrateScheme(entry as Record<string, unknown>)
    if (migrated) custom.push({ ...migrated, builtin: false })
  }
  const all = [...GRADING_SCHEME_PRESETS, ...custom]
  const selected = all.find((scheme) => scheme.id === record.selectedId)
  if (!selected) return null
  return { custom, selected }
}

export function loadGradingSchemeState(): GradingSchemeState {
  let custom: GradingScheme[] = []
  let selectedId = DEFAULT_GRADING_SCHEME.id
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>
        if (Array.isArray(record.custom)) {
          for (const entry of record.custom) {
            if (typeof entry !== 'object' || entry === null) continue
            const migrated = migrateScheme(entry as Record<string, unknown>)
            if (migrated) custom.push({ ...migrated, builtin: false })
          }
        }
        if (typeof record.selectedId === 'string') selectedId = record.selectedId
      }
    }
  } catch {
    // localStorage 不可用時回到預設範本。
  }
  const all = [...GRADING_SCHEME_PRESETS, ...custom]
  const selected = all.find((scheme) => scheme.id === selectedId) ?? DEFAULT_GRADING_SCHEME
  return { custom, selected }
}

export function saveGradingSchemeState(selectedId: string, custom: readonly GradingScheme[]): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ selectedId, custom: custom.map((scheme) => cloneGradingScheme(scheme)) }),
    )
  } catch {
    // 無法寫入 localStorage 時仍保留本次操作狀態。
  }
}

/** 找出分數對應的等第級距；分數必須在 0–maxScore。 */
export function gradeBandFor(score: number, bands: readonly GradeBand[], maxScore = 100): GradeBand | null {
  if (!Number.isFinite(score) || score < 0 || score > maxScore) return null
  const ordered = [...bands].sort((a, b) => b.min - a.min)
  return ordered.find((band) => score >= band.min) ?? ordered[ordered.length - 1] ?? null
}
