import { useState } from 'react'
import { ArrowClockwise } from '@phosphor-icons/react'
import ProtoShell from './ProtoShell'
import { PROTO_RECORDS } from './mock'

export default function ProtoRecords() {
  const [syncing, setSyncing] = useState(false)
  const [synced, setSynced] = useState(false)
  const terms = Object.keys(PROTO_RECORDS).sort().reverse()

  function sync() {
    if (syncing) return
    setSyncing(true)
    window.setTimeout(() => {
      setSyncing(false)
      setSynced(true)
    }, 800)
  }

  return (
    <ProtoShell active="records">
      <div className="proto-meta-row">
        <div className="proto-meta-pills">
          <span className="proto-meta-pill">上次同步 昨天 18:32</span>
        </div>
        <button className="proto-share" disabled={syncing} onClick={sync}>
          <ArrowClockwise size={13} aria-hidden="true" />
          {syncing ? '同步中…' : '同步成績'}
        </button>
      </div>

      <section className="proto-hero" aria-label="成績">
        <div className="proto-hero-title">
          成績. <span>學校現在看到的我.</span>
        </div>
        {synced && <div className="proto-toast">已是最新</div>}
      </section>

      {terms.map((term) => {
        const rows = PROTO_RECORDS[term] ?? []
        const credits = rows.reduce((sum, r) => sum + r.credits, 0)
        return (
          <section className="proto-sec" key={term} aria-label={`${term} 學期成績`}>
            <div className="proto-sec-head">
              <h2 className="proto-h2">
                {term}. <span>{rows.length} 門，共 {credits} 學分.</span>
              </h2>
            </div>
            <div className="proto-table-head" aria-hidden="true">
              <span>Rank</span>
              <span>課程</span>
              <span>學分</span>
              <span style={{ textAlign: 'right' }}>成績</span>
            </div>
            {rows.map((record, i) => (
              <div className="proto-row" key={record.code}>
                <span className="proto-rank">{String(i + 1).padStart(2, '0')}</span>
                <div className="proto-row-main">
                  <span className="proto-row-name">{record.name}</span>
                </div>
                <span className="proto-plan-row-meta">{record.credits} 學分</span>
                <span className="proto-grade">{record.grade}</span>
              </div>
            ))}
          </section>
        )
      })}
    </ProtoShell>
  )
}
