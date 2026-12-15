import { useState } from 'react'
import type { ReactNode } from 'react'
import './proto.css'

const TABS = [
  { href: '/proto', label: '進度' },
  { href: '/proto/plan', label: '排課' },
  { href: '/proto/records', label: '成績' },
] as const

export default function ProtoShell({
  active,
  children,
}: {
  active: 'progress' | 'plan' | 'records'
  children: ReactNode
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const index = active === 'progress' ? 0 : active === 'plan' ? 1 : 2
  return (
    <div className="proto">
      <header className="proto-top">
        <div className="proto-top-row">
          <span className="proto-mark" aria-hidden="true" />
          <span className="proto-brand">海大修課</span>
          <nav className="proto-nav" aria-label="主導航">
            {TABS.map((tab, i) => (
              <a key={tab.href} href={tab.href} aria-current={i === index ? 'page' : undefined}>
                {tab.label}
              </a>
            ))}
          </nav>
          <button
            className="proto-menu-btn"
            aria-expanded={menuOpen}
            aria-label="選單"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="proto-menu-lines" aria-hidden="true" />
          </button>
        </div>
      </header>
      {menuOpen && (
        <nav className="proto-mobile-menu" aria-label="主導航">
          {TABS.map((tab, i) => (
            <a key={tab.href} href={tab.href} aria-current={i === index ? 'page' : undefined}>
              {tab.label}
            </a>
          ))}
        </nav>
      )}
      <main className="proto-inner">
        {children}
        <footer className="proto-footer">
          <span>原型・假資料</span>
          <span>參考用，認定以系辦公告為準。</span>
        </footer>
      </main>
    </div>
  )
}
