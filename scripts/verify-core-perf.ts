// 純引擎效能基準（NFR-02）：不連 DB、不連網路，可重現。
// 用法：npm run verify:perf
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { evaluate } from '../src/rules/engine'
import { validateRule } from '../src/rules/schema'

const raw: unknown = JSON.parse(readFileSync('db/seed/rules/113-cse.json', 'utf8'))
const validation = validateRule(raw)
if (!validation.ok) {
  console.error('seed rule invalid', validation.problems)
  process.exit(1)
}
const rule = validation.rule
const records = Array.from({ length: 200 }, (_, index) => ({
  recordKey: `bench-${index}`,
  code: `BENCH${String(index).padStart(3, '0')}`,
  name: `效能測試課程 ${index}`,
  credits: 3,
  status: 'passed',
  term: `${113 + Math.floor(index / 20)}-${(index % 2) + 1}`,
  score: 80,
  outcome: 'numeric',
  type: '選修',
}))
const context = {
  scenario: 'inProgress' as const,
  assignments: Object.fromEntries(records.slice(0, 20).map((record) => [record.code, { categoryId: 'ELE', tags: ['inner'] }])),
  checklistStates: { conduct: { state: 'done' as const }, english: { state: 'pending' as const } },
}
const trials = 300
for (let index = 0; index < 20; index += 1) evaluate(rule, records, context)
const durations: number[] = []
for (let index = 0; index < trials; index += 1) {
  const started = performance.now()
  evaluate(rule, records, context)
  durations.push(performance.now() - started)
}
durations.sort((a, b) => a - b)
const percentile = (p: number) => durations[Math.min(durations.length - 1, Math.floor((durations.length - 1) * p))]!
const summary = {
  date: new Date().toISOString(),
  node: process.version,
  records: records.length,
  trials,
  minMs: Number(durations[0]!.toFixed(2)),
  p50Ms: Number(percentile(0.5).toFixed(2)),
  p95Ms: Number(percentile(0.95).toFixed(2)),
  maxMs: Number(durations[durations.length - 1]!.toFixed(2)),
  targetP95Ms: 100,
}
console.log(JSON.stringify(summary, null, 2))
if (summary.p95Ms > summary.targetP95Ms) {
  console.error(`效能基準失敗：P95 ${summary.p95Ms}ms 超過 ${summary.targetP95Ms}ms`)
  process.exit(1)
}
