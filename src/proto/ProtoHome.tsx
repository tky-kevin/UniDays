import ProtoShell from './ProtoShell'
import { PROTO_GAPS, PROTO_MET_NOTE, PROTO_PENDING, PROTO_TOTAL_DONE, PROTO_TOTAL_NEED } from './mock'

export default function ProtoHome() {
  const remaining = PROTO_TOTAL_NEED - PROTO_TOTAL_DONE
  const percent = Math.round((PROTO_TOTAL_DONE / PROTO_TOTAL_NEED) * 100)
  return (
    <ProtoShell active="progress">
      <section className="proto-hero" aria-label="畢業進度">
        <div className="proto-hero-kicker">離畢業</div>
        <div className="proto-hero-number">
          {PROTO_TOTAL_DONE}
          <small>／{PROTO_TOTAL_NEED} 學分</small>
        </div>
        <div className="proto-hero-sub">
          還差 <strong>{remaining} 學分</strong>
        </div>
        <div className="proto-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${percent}%` }} />
        </div>
      </section>

      <h2 className="proto-h2">還沒達成的</h2>
      {PROTO_GAPS.map((gap, rank) => (
        <div className="proto-card" key={gap.id}>
          <div className="proto-gap">
            <span className="proto-gap-rank">{String(rank + 1).padStart(2, '0')}</span>
            <div className="proto-gap-main">
              <div className="proto-gap-name">{gap.name}</div>
              <div className="proto-gap-detail">
                已修 {gap.done}／應修 {gap.need}
              </div>
            </div>
            <span className="proto-gap-short">差 {gap.need - gap.done}</span>
          </div>
        </div>
      ))}

      <h2 className="proto-h2">已經達成的</h2>
      <div className="proto-card">
        <div className="proto-done-line">
          <span aria-hidden="true">✓</span>
          <span>{PROTO_MET_NOTE}</span>
        </div>
      </div>

      <details className="proto-pending">
        <summary>待確認（{PROTO_PENDING.length}）</summary>
        {PROTO_PENDING.map((item) => (
          <div className="proto-pending-body" key={item.id}>
            <strong>{item.name}</strong>
            <div>{item.hint}</div>
          </div>
        ))}
      </details>
    </ProtoShell>
  )
}
