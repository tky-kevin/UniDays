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
        <div className="proto-hero-dots" aria-hidden="true" />
        <span className="proto-hero-meta">上次同步 昨天 18:32 GMT+8</span>
        <h1 className="proto-hero-title">Records</h1>
        <p className="proto-hero-copy">學校現在看到的我。同步後，進度頁的數字會跟著更新。</p>
        <div className="proto-btn-row">
          <button className="proto-btn" disabled={syncing} onClick={sync}>
            {syncing ? '同步中…' : '同步成績'}
          </button>
        </div>
        {synced && <div className="proto-toast">已是最新</div>}
      </section>

      <section className="proto-section" aria-label="修課紀錄">
        <h2 className="proto-section-title">
          <strong>Transcript.</strong> 修課紀錄。
        </h2>
        {terms.map((term) => (
          <div key={term}>
            <div className="proto-term">{term} 學期</div>
            <div className="proto-list">
              {(PROTO_RECORDS[term] ?? []).map((record) => (
                <div className="proto-list-row" key={record.code}>
                  <span className="proto-list-name" style={{ flex: 1, minWidth: 0 }}>
                    {record.name}
                  </span>
                  <span className="proto-card-meta" style={{ whiteSpace: 'nowrap' }}>
                    {record.credits} 學分
                  </span>
                  <span className="proto-grade">{record.grade}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
    </ProtoShell>
  )
}
