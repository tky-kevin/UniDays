import type { ReactNode } from 'react'
import { DemoIdentitySwitch } from './DemoIdentitySwitch'
import { Icon } from './Icon'

type NavKey = 'progress' | 'records' | 'plan'

interface AppShellProps {
  active: NavKey
  /** 固定在頁首下方的範圍提醒；沒有資料時也要顯示「部分檢核」。 */
  notice: ReactNode
  /** 提示條左側標籤；預設「部分檢核」。 */
  noticeLabel?: string
  /** 已登出時不顯示登出按鈕。 */
  signedOut?: boolean
  children: ReactNode
}

const NAV: Array<{ key: NavKey; href: string; label: string }> = [
  { key: 'progress', href: '/', label: '畢業進度' },
  { key: 'records', href: '/records', label: '修課紀錄' },
  { key: 'plan', href: '/plan', label: '修課規劃' },
]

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

export function AppShell({ active, notice, noticeLabel = '部分檢核', signedOut = false, children }: AppShellProps) {
  return (
    <>
      <a className="skip-link" href="#main-content">
        跳至主要內容
      </a>
      <header className="app-header">
        <div className="page-width header-content">
          <a className="brand brand-link" href="/" aria-label="NTOUER Academic Planner 首頁">
            <img className="brand-icon" src="/icon-zh.png" alt="" width="40" height="40" />
            <div>
              <h1>
                NTOUER <span>Academic Planner</span>
              </h1>
              <p>海大智慧修課與畢業規劃系統</p>
            </div>
          </a>
          <nav className="app-nav" aria-label="主要導覽">
            {NAV.map((item) => (
              <a
                key={item.key}
                href={item.href}
                className={item.key === active ? 'is-active' : undefined}
                aria-current={item.key === active ? 'page' : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="header-actions">
            <DemoIdentitySwitch />
            <span className="iteration-label">
              I2 <span>Demo</span>
            </span>
            {signedOut ? null : (
              <button type="button" className="nav-user-button" onClick={() => void logout()}>
                登出
              </button>
            )}
          </div>
        </div>
      </header>

      <aside className="test-notice" aria-label="檢核範圍提醒">
        <div className="page-width notice-content">
          <Icon name="info" />
          <strong title="僅檢核部分畢業條件，不代表正式畢業資格">{noticeLabel}</strong>
          <span>{notice}</span>
        </div>
      </aside>

      {children}

      <footer className="page-width app-footer">
        <span>NTOUER Academic Planner · I2</span>
        <p>規則由系所維護，資料來自教務系統；有疑義請洽系辦。</p>
      </footer>
    </>
  )
}
