// 共用 API 錯誤型別與情境型別（檔名沿用舊 mockProgress，避免大量 import 改動）。
export type Scenario = 'completed' | 'inProgress' | 'planned'

export interface ProgressApiErrorOptions {
  status?: number
  retryable?: boolean
  details?: unknown[]
}

export class ProgressApiError extends Error {
  readonly code: string
  readonly requestId: string | null
  readonly status: number | undefined
  readonly retryable: boolean
  readonly details: unknown[] | undefined

  constructor(
    code: string,
    message: string,
    requestId: string | null = null,
    options: ProgressApiErrorOptions = {},
  ) {
    super(message)
    this.name = 'ProgressApiError'
    this.code = code
    this.requestId = requestId
    this.status = options.status
    this.retryable = options.retryable ?? false
    this.details = options.details
  }
}
