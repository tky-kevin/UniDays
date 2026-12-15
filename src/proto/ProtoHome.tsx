import ProtoShell from './ProtoShell'
import { PROTO_GAPS, PROTO_MET_NOTE, PROTO_PENDING, PROTO_TOTAL_DONE, PROTO_TOTAL_NEED } from './mock'

export default function ProtoHome() {
  const remaining = PROTO_TOTAL_NEED - PROTO_TOTAL_DONE
  return (
    <ProtoShell active="progress">
      <section className="proto-hero" aria-label="畢業進度">
        <div className="proto-hero-dots" aria-hidden="true" />
        <span className="proto-hero-meta">Updated 12 月 6 日 03:14 GMT+8</span>
        <h1 className="proto-hero-title">Graduation</h1>
        <p className="proto-hero-copy">
          已修 {PROTO_TOTAL_DONE} 學分，還差 {remaining} 學分。
          下面列出尚未達成的要求，達成的一律收起。
        </p>
      </section>

      <section className="proto-section" aria-label="總學分">
        <h2 className="proto-section-title">
          <strong>Credits.</strong> 總學分進度。
        </h2>
        <div className="proto-big">
          {PROTO_TOTAL_DONE}
          <small>／{PROTO_TOTAL_NEED}</small>
        </div>
        <div className="proto-big-label">
          還差 <strong style={{ color: 'var(--neg)' }}>{remaining}</strong> 學分
        </div>
      </section>

      <section className="proto-section" aria-label="尚未達成">
        <h2 className="proto-section-title">
          <strong>Gaps.</strong> 還沒達成的要求。
        </h2>
        <div className="proto-rows">
          {PROTO_GAPS.map((gap, index) => {
            const short = gap.need - gap.done
            const percent = gap.need === 0 ? 100 : Math.round((gap.done / gap.need) * 100)
            return (
              <div className="proto-row" key={gap.id}>
                <span className="proto-row-rank">{String(index + 1).padStart(2, '0')}</span>
                <div className="proto-row-name">
                  {gap.name}
                  <div className="proto-row-sub">
                    已修 {gap.done}／應修 {gap.need}
                  </div>
                </div>
                <div
                  className="proto-row-bar"
                  role="progressbar"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${gap.name}進度`}
                >
                  <i style={{ width: `${percent}%` }} />
                </div>
                <span className="proto-row-value" data-tone="warn">
                  差 {short}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="proto-section" aria-label="已達成與待確認">
        <h2 className="proto-section-title">
          <strong>Done.</strong> 已達成與待確認。
        </h2>
        <div className="proto-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, color: 'var(--ok)' }}>
          <span aria-hidden="true">✓</span>
          <span>{PROTO_MET_NOTE}</span>
        </div>
        <div style={{ height: 8 }} />
        <details className="proto-pending">
          <summary>待確認（{PROTO_PENDING.length}）</summary>
          {PROTO_PENDING.map((item) => (
            <div className="proto-pending-body" key={item.id}>
              <strong>{item.name}</strong>
              <div>{item.hint}</div>
            </div>
          ))}
        </details>
      </section>
    </ProtoShell>
  )
}
