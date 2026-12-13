import type { ReactNode } from 'react'
import { CalendarPlus, ChartBar, GraduationCap } from '@phosphor-icons/react'
import './proto.css'

const TABS = [
  { href: '/proto', label: '進度', Icon: ChartBar },
  { href: '/proto/plan', label: '排課', Icon: CalendarPlus },
  { href: '/proto/records', label: '成績', Icon: GraduationCap },
] as const

export default function ProtoShell({
  active,
  flag = '原型・假資料',
  children,
}: {
  active: 'progress' | 'plan' | 'records'
  flag?: string
  children: ReactNode
}) {
  const index = active === 'progress' ? 0 : active === 'plan' ? 1 : 2
  return (
    <div className="proto">
      <header className="proto-topbar">
        <div className="proto-topbar-row">
          <span className="proto-brand">海大修課助手</span>
          <nav className="proto-topnav" aria-label="主導航">
            {TABS.map((tab, i) => (
              <a key={tab.href} href={tab.href} aria-current={i === index ? 'page' : undefined}>
                {tab.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="proto-inner">
        <span className="proto-flag">{flag}</span>
        {children}
        <footer className="proto-footer">參考用，認定以系辦公告為準。</footer>
      </main>
      <nav className="proto-tabbar" aria-label="主導航">
        {TABS.map((tab, i) => (
          <a key={tab.href} href={tab.href} aria-current={i === index ? 'page' : undefined}>
            <tab.Icon size={22} weight={i === index ? 'fill' : 'regular'} aria-hidden="true" />
            {tab.label}
          </a>
        ))}
      </nav>
    </div>
  )
}
