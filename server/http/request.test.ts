import type { IncomingMessage } from 'node:http'
import { describe, expect, it } from 'vitest'
import { isSameOrigin } from './request.js'

function req(headers: Record<string, string>): IncomingMessage {
  return { headers } as unknown as IncomingMessage
}

describe('isSameOrigin', () => {
  it('沒有 Origin（curl、伺服器端呼叫）放行', () => {
    expect(isSameOrigin(req({ host: 'localhost:3000' }))).toBe(true)
  })

  it('Origin 與保留的 Host 相同時放行（Vite dev proxy changeOrigin: false）', () => {
    expect(isSameOrigin(req({ origin: 'http://localhost:5173', host: 'localhost:5173' }))).toBe(true)
    expect(isSameOrigin(req({ origin: 'http://127.0.0.1:3000', host: '127.0.0.1:3000' }))).toBe(true)
  })

  it('proxy 把 Host 改寫成 upstream 時視為不同源（迴歸：Vite 預設 changeOrigin: true）', () => {
    expect(isSameOrigin(req({ origin: 'http://localhost:5173', host: '127.0.0.1:3000' }))).toBe(false)
  })

  it('主機、port、scheme 任一不同即拒絕', () => {
    expect(isSameOrigin(req({ origin: 'http://localhost:5173', host: 'localhost:3000' }))).toBe(false)
    expect(isSameOrigin(req({ origin: 'http://localhost:5173', host: '127.0.0.1:5173' }))).toBe(false)
    expect(isSameOrigin(req({ origin: 'https://evil.example', host: 'localhost:3000' }))).toBe(false)
    expect(isSameOrigin(req({ origin: 'https://example.com', host: 'example.com:80' }))).toBe(false)
  })

  it('大小寫與預設 port 以 URL 正規化後比對', () => {
    expect(isSameOrigin(req({ origin: 'http://Example.COM', host: 'example.com' }))).toBe(true)
    expect(isSameOrigin(req({ origin: 'http://example.com', host: 'example.com:80' }))).toBe(true)
    expect(isSameOrigin(req({ origin: 'https://example.com', host: 'example.com:443' }))).toBe(true)
    expect(isSameOrigin(req({ origin: 'http://[::1]:5173', host: '[::1]:5173' }))).toBe(true)
  })

  it('Origin 無效、缺少 Host 或 Host 格式不合法時拒絕', () => {
    expect(isSameOrigin(req({ origin: 'null', host: 'localhost:3000' }))).toBe(false)
    expect(isSameOrigin(req({ origin: 'file://localhost', host: 'localhost' }))).toBe(false)
    expect(isSameOrigin(req({ origin: 'http://localhost:3000' }))).toBe(false)
    expect(isSameOrigin(req({ origin: 'http://localhost:3000', host: 'localhost:3000/evil' }))).toBe(false)
    expect(isSameOrigin(req({ origin: 'http://localhost:3000', host: 'user@localhost:3000' }))).toBe(false)
  })
})
