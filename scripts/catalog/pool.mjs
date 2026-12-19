// 簡單 worker pool：同 process 內併發，非同機器多工。
// 用法：runPool(items, limit, worker) — worker(item, index) 可抛錯，結果按輸入順序回傳。
// 校務主機是生產環境，呼叫端併發數請節制（details 預設 4、上限 8）。
export async function runPool(items, limit, worker) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('pool limit 必須是 >= 1 的整數')
  const results = new Array(items.length)
  let next = 0
  async function run() {
    while (true) {
      const index = next
      next += 1
      if (index >= items.length) return
      try {
        results[index] = { ok: true, value: await worker(items[index], index) }
      } catch (error) {
        results[index] = { ok: false, error }
      }
    }
  }
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, () => run())
  await Promise.all(runners)
  return results
}

/** 重試＋退避：校務主機會抖動（entry 轉址、timeout），列表頁與明細都靠它保命。 */
export async function withRetry(label, attempts, baseDelayMs, fn) {
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn(attempt)
    } catch (error) {
      lastError = error
      if (attempt < attempts) {
        const delayMs = baseDelayMs * 2 ** (attempt - 1)
        console.log(JSON.stringify({ level: 'warn', message: `重試 ${label}（${attempt}/${attempts}）`, waitMs: delayMs }))
        await new Promise((resolve) => setTimeout(resolve, delayMs))
      }
    }
  }
  throw lastError
}

// node scripts/catalog/pool.mjs --self-test
if (process.argv.includes('--self-test')) {
  const order = []
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const results = await runPool([1, 2, 3, 4, 5], 2, async (item) => {
    order.push(`start-${item}`)
    await sleep(item === 3 ? 30 : 5)
    if (item === 3) throw new Error('boom-3')
    order.push(`end-${item}`)
    return item * 10
  })
  const assert = (cond, message) => {
    if (!cond) {
      console.error(`self-test 失敗：${message}`)
      process.exit(1)
    }
  }
  assert(results.length === 5, '結果數量')
  assert(results[0].ok && results[0].value === 10, '順序對應')
  assert(!results[2].ok && results[2].error.message === 'boom-3', '錯誤收集')
  assert(results[4].ok && results[4].value === 50, '尾項')
  // limit=2 時第 2 個任務應在第 1 個完成前就啟動（併發證據）
  assert(order.indexOf('start-2') < order.indexOf('end-1'), `有併發 ${JSON.stringify(order)}`)
  console.log(JSON.stringify({ level: 'info', message: 'pool self-test 通過', order }))
}
