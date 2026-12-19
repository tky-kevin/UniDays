import type { ReactNode } from 'react'
import { DemoIdentitySwitch } from './DemoIdentitySwitch'

type AdminNav = 'home' | 'validate' | 'review'

interface AdminShellProps {
  active: AdminNav
  versionId?: string | null
  subtitle: string
  children: ReactNode
}

const LABELS: Record<AdminNav, string> = {
  home: '規則版本',
  validate: '驗證與測試',
  review: '審核與發布',
}

async function logout(): Promise<void> {
  try {
    await Promise.all([
      fetch('/auth/session', { method: 'DELETE', credentials: 'same-origin' }),
      fetch('/auth/demo', { method: 'DELETE', credentials: 'same-origin' }),
    ])
  } finally {
    window.location.href = '/'
  }
}

export function AdminShell({ active, versionId, subtitle, children }: AdminShellProps) {
  const query = versionId ? `?versionId=${encodeURIComponent(versionId)}` : ''
  const links: Array<{ key: AdminNav; href: string }> = [
    { key: 'home', href: '/admin' },
    { key: 'validate', href: `/admin/validate${query}` },
    { key: 'review', href: `/admin/review${query}` },
  ]

  return (
    <div className="admin-layout">
      <a className="skip-link" href="#main-content">
        跳至主要內容
      </a>
      <aside className="admin-sidebar">
        <a className="admin-brand" href="/admin">
          <img className="brand-icon" src="/icon-zh.png" alt="" width="38" height="38" />
          <div>
            <strong>NTOUER</strong>
            <span>Academic Planner</span>
          </div>
        </a>
        <p className="admin-console-label">ADMIN CONSOLE</p>
        <nav className="admin-nav" aria-label="管理端導覽">
          {links.map((link) => (
            <a
              key={link.key}
              href={link.href}
              className={link.key === active ? 'is-active' : undefined}
              aria-current={link.key === active ? 'page' : undefined}
            >
              {LABELS[link.key]}
            </a>
          ))}
        </nav>
        <div className="admin-sidebar-foot">
          <a className="text-button" href="/">
            學生端
          </a>
        </div>
      </aside>

      <div className="admin-content">
        <div className="admin-topbar">
          <span>
            <b>規則管理端</b> / {subtitle}
          </span>
          <span className="admin-topbar-user">
            <DemoIdentitySwitch />
            <span>系統管理員</span>
            <button type="button" className="text-button" onClick={() => void logout()}>
              登出
            </button>
          </span>
        </div>
        {children}
      </div>
    </div>
  )
}
