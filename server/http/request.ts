// 請求層小工具：JSON body 讀取（有大小上限）與同源檢查（api-spec §2 的 CSRF 防線）。
import type { IncomingMessage } from 'node:http'

export class RequestBodyError extends Error {
  constructor(readonly reason: 'too-large' | 'invalid-json' | 'missing') {
    super(reason)
    this.name = 'RequestBodyError'
  }
}

const DEFAULT_LIMIT = 16 * 1024

/** 讀 JSON body；空 body 回 undefined（PATCH 這種全選填的端點需要它）。 */
export async function readJsonBody(req: IncomingMessage, limit = DEFAULT_LIMIT): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    size += buffer.length
    if (size > limit) throw new RequestBodyError('too-large')
    chunks.push(buffer)
  }
  if (size === 0) return undefined
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (text === '') return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new RequestBodyError('invalid-json')
  }
}

function normalizedHost(host: string, protocol: 'http:' | 'https:'): string | null {
  // Host 只能有 hostname[:port]；拒絕空白、path、userinfo 等會讓 URL 解析寬容通過的值。
  if (host === '' || /[\s/?#@\\]/.test(host)) return null
  try {
    const url = new URL(`${protocol}//${host}`)
    if (url.username !== '' || url.password !== '' || url.pathname !== '/' || url.search !== '' || url.hash !== '') {
      return null
    }
    return url.host
  } catch {
    return null
  }
}

/**
 * 變更類請求必須同源；沒有 Origin（curl、伺服器端呼叫）時放行，cookie 仍受 SameSite 保護。
 * 以 URL 正規化後比對 host（含 port）：大小寫與預設 port（http:80／https:443）不敏感，
 * 但 scheme、主機或 port 任一不同即視為不同源。反向前提是 proxy 保留原始 Host
 * （Vite dev proxy 必須 changeOrigin: false）。
 */
export function isSameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  if (!origin) return true
  const host = req.headers.host
  if (!host) return false
  try {
    const originUrl = new URL(origin)
    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') return false
    const expectedHost = normalizedHost(host, originUrl.protocol)
    return expectedHost !== null && originUrl.host === expectedHost
  } catch {
    return false
  }
}

export function asObject(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}
