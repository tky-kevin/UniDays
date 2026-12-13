import { useState } from 'react'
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
      <section className="proto-hero" aria-label="成績同步">
        <div className="proto-hero-kicker">學校現在看到的我</div>
        <div className="proto-hero-sub">上次同步：昨天 18:32</div>
        <div className="proto-btn-row">
          <button className="proto-btn" disabled={syncing} onClick={sync}>
            {syncing ? '同步中…' : '同步成績'}
          </button>
        </div>
        {synced && <div className="proto-toast">已是最新</div>}
      </section>

      {terms.map((term) => (
        <div key={term}>
          <div className="proto-term">{term} 學期</div>
          <div className="proto-card">
            {(PROTO_RECORDS[term] ?? []).map((record) => (
              <div className="proto-record" key={record.code}>
                <span className="proto-record-name">{record.name}</span>
                <span className="proto-record-credits">{record.credits} 學分</span>
                <span className="proto-grade">{record.grade}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </ProtoShell>
  )
}
