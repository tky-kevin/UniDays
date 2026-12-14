import { useMemo, useState } from 'react'
import { Books } from '@phosphor-icons/react'
import ProtoShell from './ProtoShell'
import { PROTO_CATALOG, slotLabel } from './mock'
import type { ProtoCourse } from './mock'
import { decodePlanShortCode, encodePlanShortCode } from '../extension/short-code'

type Pick = { course: ProtoCourse; key: string }

function pickKey(course: ProtoCourse): string {
  return `${course.code}|${course.teachers.join(',')}|${course.slots.map((s) => `${s.weekday}-${s.periods}`).join(',')}`
}

export default function ProtoPlan() {
  const [query, setQuery] = useState('')
  const [picks, setPicks] = useState<readonly Pick[]>([])
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState<'idle' | 'done' | 'manual'>('idle')
  const [manualCode, setManualCode] = useState('')

  const results = useMemo(() => {
    const text = query.trim()
    if (text.length === 0) return PROTO_CATALOG
    return PROTO_CATALOG.filter(
      (course) =>
        course.name.includes(text) ||
        course.code.toLowerCase().includes(text.toLowerCase()) ||
        course.teachers.some((teacher) => teacher.includes(text)),
    )
  }, [query])

  const pickedKeys = useMemo(() => new Set(picks.map((pick) => pick.key)), [picks])
  const totalCredits = picks.reduce((sum, pick) => sum + pick.course.credits, 0)

  function add(course: ProtoCourse) {
    const key = pickKey(course)
    if (pickedKeys.has(key)) return
    setPicks((current) => [...current, { course, key }])
    setSaved(false)
    setCopied('idle')
  }

  function remove(key: string) {
    setPicks((current) => current.filter((pick) => pick.key !== key))
    setSaved(false)
    setCopied('idle')
  }

  function buildShortCode(): string {
    const code = encodePlanShortCode({
      format: 'plan-export-v1',
      term: '115-2',
      items: picks.map((pick, order) => ({
        courseCode: pick.course.code,
        sectionId: '',
        offeringId: '',
        sourcePkno: null,
        order,
        display: {
          courseName: pick.course.name,
          instructors: pick.course.teachers,
          meetingSlots: pick.course.slots.map((slot) => ({
            weekday: slot.weekday,
            periodCode: slot.periods,
            room: slot.room,
          })),
          classroom: pick.course.slots[0]?.room ?? null,
        },
      })),
    })
    // 自我驗證：編出來必須解得回去，否則不給複製。
    const roundtrip = decodePlanShortCode(code)
    if (!roundtrip.ok) throw new Error('short-code roundtrip failed')
    return code
  }

  async function copy() {
    try {
      const code = buildShortCode()
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code)
        setCopied('done')
      } else {
        setManualCode(code)
        setCopied('manual')
      }
    } catch {
      try {
        const code = buildShortCode()
        setManualCode(code)
        setCopied('manual')
      } catch {
        setCopied('idle')
      }
    }
  }

  return (
    <ProtoShell active="plan">
      <div className="proto-meta-row">
        <div className="proto-meta-pills">
          <span className="proto-meta-pill">115-2</span>
          <span className="proto-meta-pill">
            {picks.length} 門 · {totalCredits} 學分
          </span>
        </div>
        {picks.length > 0 && (
          <button className="proto-share" onClick={copy}>
            複製選課碼
          </button>
        )}
      </div>

      <section className="proto-hero" aria-label="排課">
        <div className="proto-hero-title">
          排課. <span>下學期想修什麼.</span>
        </div>
      </section>

      <section className="proto-sec" aria-label="課程結果">
        <div className="proto-sec-head">
          <h2 className="proto-h2">
            課程. <span>搜到就加入清單.</span>
          </h2>
          <div className="proto-sec-controls">
            <span className="proto-meta-pill">{results.length} 門</span>
          </div>
        </div>
        <input
          className="proto-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜課名、老師、課號"
          aria-label="搜尋課程"
        />
        <div style={{ marginTop: 12 }}>
          <div className="proto-table-head" aria-hidden="true">
            <span>Rank</span>
            <span>課程</span>
            <span>時間</span>
            <span style={{ textAlign: 'right' }}>學分</span>
          </div>
          {results.map((course, i) => {
            const key = pickKey(course)
            const added = pickedKeys.has(key)
            return (
              <div className="proto-row" key={key}>
                <span className="proto-rank">{String(i + 1).padStart(2, '0')}</span>
                <div className="proto-row-main">
                  <span className="proto-iconbox">
                    <Books size={13} aria-hidden="true" />
                  </span>
                  <span className="proto-row-name">{course.name}</span>
                  <span className="proto-row-tag">{course.tag}</span>
                </div>
                <div className="proto-row-bar" style={{ background: 'transparent', height: 'auto' }} aria-hidden="true">
                  <div className="proto-plan-row-meta">
                    {course.teachers.join('、')} · {course.slots.map(slotLabel).join('、')}
                    <br />
                    {course.code}
                  </div>
                </div>
                <div className="proto-row-nums">
                  {course.credits} 學分
                  <small>
                    <button className="proto-add" disabled={added} onClick={() => add(course)} aria-label={added ? `已加入${course.name}` : `加入${course.name}`}>
                      {added ? '已加入' : '加入'}
                    </button>
                  </small>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="proto-sec" aria-label="我的清單">
        <div className="proto-sec-head">
          <h2 className="proto-h2">
            我的清單. <span>{picks.length} 門，共 {totalCredits} 學分.</span>
          </h2>
        </div>
        <div className="proto-card" style={{ paddingTop: 6, paddingBottom: 6 }}>
          {picks.length === 0 ? (
            <div className="proto-empty">還沒加入任何課，從上面搜尋加入吧</div>
          ) : (
            picks.map((pick) => (
              <div className="proto-plan-row" key={pick.key}>
                <div className="proto-plan-row-main">
                  <div>{pick.course.name}</div>
                  <div className="proto-plan-row-meta">
                    {pick.course.teachers.join('、')} · {pick.course.slots.map(slotLabel).join('、')}
                  </div>
                </div>
                <button className="proto-remove" onClick={() => remove(pick.key)} aria-label={`移除${pick.course.name}`}>
                  移除
                </button>
              </div>
            ))
          )}
        </div>

        {picks.length > 0 && (
          <div className="proto-btn-row">
            <button className="proto-btn" onClick={() => setSaved(true)}>
              儲存
            </button>
            <button className="proto-btn proto-btn-ghost" onClick={copy}>
              複製選課碼
            </button>
          </div>
        )}
        {saved && <div className="proto-toast">已儲存，下學期就照這份修</div>}
        {copied === 'done' && <div className="proto-toast">已複製，選課時貼上即可</div>}
        {copied === 'manual' && (
          <textarea className="proto-codebox" readOnly rows={4} value={manualCode} aria-label="選課短碼（手動複製）" />
        )}
      </section>
    </ProtoShell>
  )
}
