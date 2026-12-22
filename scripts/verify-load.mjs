// 負載測試（NFR-01）：對執行中的 UniDays API 發送並發請求，驗證錯誤率與 P95 回應時間。
// 用法：
//   npm run verify:load -- --url http://127.0.0.1:3000 --concurrency 100 --requests 500
//   npm run verify:load -- --url https://unidays-4ves.onrender.com --out docs/.../load-test-summary.json
// 說明：預設以 Demo 身分 dev-sysadmin 取得 cookie（僅非 production 可用）；正式環境可以 --cookie 傳入 session。
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  if (index < 0) return fallback
  return process.argv[index + 1] ?? fallback
}

const base = String(arg('url', 'http://127.0.0.1:3000')).replace(/\/+$/, '')
const concurrency = Math.max(1, Number(arg('concurrency', '100')))
const totalRequests = Math.max(concurrency, Number(arg('requests', '500')))
const demoSub = String(arg('demo-sub', 'dev-sysadmin'))
const explicitCookie = arg('cookie', '')
const outPath = arg('out', '')
const targetP95Ms = Number(arg('p95-ms', '1500'))
const maxErrorRate = Number(arg('max-error-rate', '1')) / 100

const endpoints = [
  { weight: 3, path: '/api/me/progress?scenario=inProgress' },
  { weight: 2, path: '/api/me/records' },
  { weight: 2, path: '/api/me/gpa' },
  { weight: 1, path: '/api/me/plans' },
  { weight: 1, path: '/api/me/rule-selection' },
  { weight: 2, path: '/api/courses?term=115-2&limit=10' },
  { weight: 1, path: '/api/me/imports' },
  { weight: 1, path: '/api/me/profile' },
]
const sequence = endpoints.flatMap((endpoint) => Array.from({ length: endpoint.weight }, () => endpoint.path))

async function getCookie() {
  if (explicitCookie) return explicitCookie
  const response = await fetch(`${base}/auth/demo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ sub: demoSub }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) {
    throw new Error(`無法取得 Demo cookie（HTTP ${response.status}）；正式環境請以 --cookie 提供 session。`)
  }
  const setCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie') ?? '']
  return setCookies
    .map((value) => value.split(';')[0])
    .filter(Boolean)
    .join('; ')
}

async function warmup(cookie) {
  for (const requestPath of ['/healthz', ...sequence.slice(0, 4)]) {
    const response = await fetch(`${base}${requestPath}`, {
      headers: cookie ? { Cookie: cookie } : {},
      signal: AbortSignal.timeout(15_000),
    })
    await response.arrayBuffer()
  }
}

const cookie = await getCookie()
await warmup(cookie)

const durations = []
const statusCounts = {}
const errors = []
let issued = 0
const startedAt = new Date()

async function worker() {
  while (true) {
    const current = issued
    issued += 1
    if (current >= totalRequests) return
    const requestPath = sequence[current % sequence.length]
    const started = performance.now()
    try {
      const response = await fetch(`${base}${requestPath}`, {
        headers: cookie ? { Cookie: cookie } : {},
        signal: AbortSignal.timeout(15_000),
      })
      await response.arrayBuffer()
      durations.push(performance.now() - started)
      statusCounts[String(response.status)] = (statusCounts[String(response.status)] ?? 0) + 1
      if (!response.ok) errors.push({ path: requestPath, status: response.status })
    } catch (error) {
      durations.push(performance.now() - started)
      statusCounts.NETWORK_ERROR = (statusCounts.NETWORK_ERROR ?? 0) + 1
      errors.push({ path: requestPath, error: error instanceof Error ? error.message : String(error) })
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, () => worker()))
const finishedAt = new Date()
durations.sort((a, b) => a - b)
const round = (value) => Number(value.toFixed(2))
const percentile = (p) => durations[Math.min(durations.length - 1, Math.floor((durations.length - 1) * p))] ?? 0
const total = durations.length
const errorCount = errors.length
const errorRate = total === 0 ? 1 : errorCount / total
const summary = {
  date: startedAt.toISOString(),
  durationSeconds: round((finishedAt - startedAt) / 1000),
  baseUrl: base,
  concurrency,
  requests: total,
  endpoints: endpoints.map((endpoint) => `${endpoint.path} (${endpoint.weight})`),
  statusCounts,
  errorCount,
  errorRatePercent: round(errorRate * 100),
  latencyMs: {
    min: round(durations[0] ?? 0),
    mean: round(durations.reduce((sum, value) => sum + value, 0) / Math.max(1, total)),
    p50: round(percentile(0.5)),
    p95: round(percentile(0.95)),
    p99: round(percentile(0.99)),
    max: round(durations[durations.length - 1] ?? 0),
  },
  thresholds: {
    maxErrorRatePercent: 1,
    targetP95Ms,
  },
  passed: errorRate < maxErrorRate && percentile(0.95) <= targetP95Ms,
  sampleErrors: errors.slice(0, 5),
}

if (outPath) {
  mkdirSync(path.dirname(outPath), { recursive: true })
  writeFileSync(outPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
}
console.log(JSON.stringify(summary, null, 2))
if (!summary.passed) {
  console.error(
    `負載測試未通過：errorRate=${summary.errorRatePercent}%（門檻 <1%）、p95=${summary.latencyMs.p95}ms（門檻 <=${targetP95Ms}ms）`,
  )
  process.exit(1)
}
