// Importer 插件契約（I3）：把「從外部系統取得修課資料」抽成可選插件。
// 海大 AIS 是內建的第一個實作；其他學校可註冊 CSV 匯入器、貼上解析器等。
// 設計依據：docs/design/sdd.md「I3 架構更新」、docs/requirements/iteration-3-scope.md R6。

export type ImporterId = string

export interface ImporterDescription {
  id: ImporterId
  label: string
  /** 需要校外帳密（AIS、學校入口）時為 true；手動／貼上為 false。 */
  requiresCredentials: boolean
  available: boolean
  unavailableReason: string | null
}

export interface ImporterStartRequest {
  userId: string
  account?: string
  password?: string
  /** 學號來源：`bound`＝已綁定、`request`＝這次輸入（首次綁定或更換）。 */
  source?: 'bound' | 'request'
}

export interface ImporterStartResult {
  challengeId: string
  /** 需要人工輸入的題目（驗證碼圖、OTP、安全問題）；沒有挑戰時為 null。 */
  challenge: {
    prompt: string | null
    imageDataUrl: string | null
    expiresAt: string | null
  } | null
  accountMasked: string | null
  /** 插件原始欄位（例如 AIS 的 source）；供相容路由使用。 */
  meta?: Record<string, unknown>
}

export interface ImporterCompleteRequest {
  userId: string
  challengeId: string | null
  answer: string | null
}

export type ImporterRecordStatus = 'passed' | 'failed' | 'inProgress' | 'unknown'

export interface ImportedRecord {
  courseCode: string | null
  courseName: string
  credits: number | null
  score: number | null
  category: string | null
  term: string | null
  status: ImporterRecordStatus
}

export interface ImporterOutcome {
  importerId: ImporterId
  records: ImportedRecord[]
  /** 無法分類或無法對應的項目，讓 UI 標示「待確認」而不是猜。 */
  warnings: string[]
  /** 學校／系所名稱（可用於套用規則範本）；未知為 null。 */
  school: string | null
  department: string | null
  /** 插件原始結果（counts、persisted 等）；供相容路由使用。 */
  meta?: Record<string, unknown>
}

export interface ImporterPlugin {
  describe(): ImporterDescription
  start(request: ImporterStartRequest): Promise<ImporterStartResult>
  complete(request: ImporterCompleteRequest): Promise<ImporterOutcome>
}

export type ImporterErrorCode = 'IMPORTER_NOT_FOUND' | 'IMPORTER_UNAVAILABLE' | 'IMPORTER_START_FAILED' | 'IMPORTER_COMPLETE_FAILED'

export class ImporterError extends Error {
  readonly code: ImporterErrorCode
  readonly importerId: ImporterId
  readonly cause: unknown

  constructor(code: ImporterErrorCode, importerId: ImporterId, message: string, cause?: unknown) {
    super(message)
    this.name = 'ImporterError'
    this.code = code
    this.importerId = importerId
    this.cause = cause
  }
}
