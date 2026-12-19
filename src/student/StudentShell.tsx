import type { ReactNode } from 'react'
import './student.css'

const TABS = [
  { href: '/', label: '進度' },
  { href: '/plan', label: '排課' },
  { href: '/records', label: '成績' },
] as const

export default function StudentShell({
  active,
  children,
}: {
  active: 'progress' | 'plan' | 'records'
  children: ReactNode
}) {
  const index = active === 'progress' ? 0 : active === 'plan' ? 1 : 2
  return (
    <div className="stu">
      <header className="stu-top">
        <div className="stu-top-row">
          <span className="stu-mark" aria-hidden="true" />
          <span className="stu-brand">海大修課</span>
          <nav className="stu-nav" aria-label="主導航">
            {TABS.map((tab, i) => (
              <a key={tab.href} href={tab.href} aria-current={i === index ? 'page' : undefined}>
                {tab.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="stu-inner">
        {children}
        <footer className="stu-footer">
          <span>參考用，認定以系辦公告為準。</span>
        </footer>
      </main>
      <nav className="stu-tabs" aria-label="底部導航">
        {TABS.map((tab, i) => (
          <a key={tab.href} href={tab.href} aria-current={i === index ? 'page' : undefined}>
            {tab.label}
          </a>
        ))}
      </nav>
    </div>
  )
}
