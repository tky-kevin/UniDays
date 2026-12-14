import { BookOpen, Books, ChatCenteredText, Globe } from '@phosphor-icons/react'
import ProtoShell from './ProtoShell'
import { PROTO_GAPS, PROTO_MET_NOTE, PROTO_PENDING, PROTO_TOTAL_DONE, PROTO_TOTAL_NEED } from './mock'

function tagIcon(tag: string) {
  if (tag.includes('通識')) return Globe
  if (tag.includes('英文')) return ChatCenteredText
  if (tag.includes('必修')) return BookOpen
  return Books
}

const MET_ITEMS = [
  { id: 'm-req', name: '必修', detail: '已修 42／應修 42' },
  { id: 'm-ge', name: '共同教育', detail: '已修 28／應修 28' },
  { id: 'm-total', name: '總學分以外要求', detail: PROTO_MET_NOTE },
]

export default function ProtoHome() {
  const remaining = PROTO_TOTAL_NEED - PROTO_TOTAL_DONE
  return (
    <ProtoShell active="progress">
      <div className="proto-meta-row">
        <div className="proto-meta-pills">
          <span className="proto-meta-pill">115 學年度</span>
          <span className="proto-meta-pill">128 學分制</span>
        </div>
        <span className="proto-share">上次同步 昨天 18:32</span>
      </div>

      <section className="proto-hero" aria-label="畢業進度">
        <div className="proto-hero-title">
          畢業進度. <span>還差 {remaining} 學分.</span>
        </div>
        <div className="proto-hero-sub">
          已修 {PROTO_TOTAL_DONE}／應修 {PROTO_TOTAL_NEED}，<strong>還差 {remaining} 學分</strong>
        </div>
      </section>

      <section className="proto-sec" aria-label="缺口前三名">
        <div className="proto-sec-head">
          <h2 className="proto-h2">
            缺口排行. <span>按缺少學分排序.</span>
          </h2>
        </div>
        <div className="proto-top3">
          {PROTO_GAPS.map((gap, rank) => {
            const Icon = tagIcon(gap.name + gap.id)
            const short = gap.need - gap.done
            const pct = gap.need === 0 ? 100 : Math.round((gap.done / gap.need) * 100)
            return (
              <div className="proto-topcard" key={gap.id}>
                <span className="proto-topcard-rank">{String(rank + 1).padStart(2, '0')}</span>
                <span className="proto-topcard-ghost" aria-hidden="true">
                  {String(rank + 1).padStart(2, '0')}
                </span>
                <div className="proto-topcard-row">
                  <span className="proto-iconbox">
                    <Icon size={13} aria-hidden="true" />
                  </span>
                  <span className="proto-topcard-name">{gap.name}</span>
                  <span className="proto-topcard-nums">
                    {gap.done}／{gap.need}
                    <span className="proto-delta down">差 {short}</span>
                  </span>
                </div>
                <div className="proto-topcard-bar">
                  <div className="proto-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${gap.name}已修比例`}>
                    <i style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        <div className="proto-dots" aria-hidden="true" />
      </section>

      <section className="proto-sec" aria-label="缺口明細">
        <div className="proto-sec-head">
          <h2 className="proto-h2">
            缺表明細. <span>每一項差多少.</span>
          </h2>
          <div className="proto-sec-controls">
            <span className="proto-meta-pill">
              {PROTO_GAPS.length} 項未達成
            </span>
          </div>
        </div>
        <div className="proto-table-head" aria-hidden="true">
          <span>Rank</span>
          <span>項目</span>
          <span>進度</span>
          <span style={{ textAlign: 'right' }}>還差</span>
        </div>
        {PROTO_GAPS.map((gap, rank) => {
          const Icon = tagIcon(gap.name + gap.id)
          const short = gap.need - gap.done
          const pct = gap.need === 0 ? 100 : Math.round((gap.done / gap.need) * 100)
          return (
            <div className="proto-row" key={gap.id}>
              <span className="proto-rank">{String(rank + 1).padStart(2, '0')}</span>
              <div className="proto-row-main">
                <span className="proto-iconbox">
                  <Icon size={13} aria-hidden="true" />
                </span>
                <span className="proto-row-name">{gap.name}</span>
              </div>
              <div className="proto-row-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${gap.name}已修比例`}>
                <i style={{ width: `${pct}%` }} />
              </div>
              <div className="proto-row-nums">
                差 {short}
                <small>
                  已修 {gap.done}／應修 {gap.need}
                </small>
              </div>
            </div>
          )
        })}
      </section>

      <section className="proto-sec" aria-label="已經達成">
        <div className="proto-sec-head">
          <h2 className="proto-h2">
            已經達成. <span>不用再擔心這些.</span>
          </h2>
        </div>
        <div className="proto-geo">
          {MET_ITEMS.map((item, i) => (
            <div className="proto-geo-cell" key={item.id}>
              <span className="proto-rank">{String(i + 1).padStart(2, '0')}</span>
              <span className="proto-geo-dot" aria-hidden="true" />
              <span className="proto-geo-name">{item.name}</span>
              <span className="proto-geo-nums">{item.detail}</span>
            </div>
          ))}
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
      </section>
    </ProtoShell>
  )
}
