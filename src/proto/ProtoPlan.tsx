import { useMemo, useState } from 'react'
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
      <section className="proto-hero" aria-label="排課">
        <div className="proto-hero-dots" aria-hidden="true" />
        <span className="proto-hero-meta">115-2 學期・登記抽籤</span>
        <h1 className="proto-hero-title">Course Plan</h1>
        <p className="proto-hero-copy">
          搜尋課程，加入清單，儲存後複製選課碼。
          選課時貼上即可逐筆填入。
        </p>
      </section>

      <section className="proto-section" aria-label="課程搜尋">
        <h2 className="proto-section-title">
          <strong>Search.</strong> 下學期想修什麼？
        </h2>
        <input
          className="proto-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜課名、老師、課號"
          aria-label="搜尋課程"
        />
        <div className="proto-cards" style={{ marginTop: 12 }}>
          {results.map((course) => {
            const key = pickKey(course)
            const added = pickedKeys.has(key)
            return (
              <div className="proto-card" key={key}>
                <div className="proto-card-top">
                  <span>{course.code}</span>
                  <span>{course.credits} 學分</span>
                </div>
                <div className="proto-card-name">{course.name}</div>
                <div className="proto-card-meta">
                  {course.teachers.join('、')} · {course.slots.map(slotLabel).join('、')}
                </div>
                <div className="proto-card-meta">{course.tag}</div>
                <button className="proto-add" disabled={added} onClick={() => add(course)}>
                  {added ? '已加入' : '加入'}
                </button>
              </div>
            )
          })}
        </div>
      </section>

      <section className="proto-section" aria-label="我的清單">
        <h2 className="proto-section-title">
          <strong>Cart.</strong> 我的清單（{picks.length} 門，共 {totalCredits} 學分）。
        </h2>
        <div className="proto-list">
          {picks.length === 0 ? (
            <div className="proto-empty">還沒加入任何課，從上面搜尋加入吧</div>
          ) : (
            picks.map((pick) => (
              <div className="proto-list-row" key={pick.key}>
                <div className="proto-list-main">
                  <div className="proto-list-name">{pick.course.name}</div>
                  <div className="proto-list-meta">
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
