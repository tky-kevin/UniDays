import { lazy, Suspense, useEffect } from 'react'
import type { ReactNode } from 'react'
import { Route, Switch, useLocation } from 'wouter'
import { Spinner } from './components/ui/spinner'
import { AdminAccessGate } from './components/AdminAccessGate'
import { getPreferences } from './api/preferences'
import { hydrateTheme } from './design-system/theme'
import { PanelTransition } from './design-system/motion'
import StudentShell from './student/StudentShell'
import { adminNavItems, adminTabForPath, tabForPath } from './components/layout/navigation'
import ProgressPage from './pages/ProgressPage'
import GradesPage from './pages/GradesPage'
import PlanPage from './pages/PlanPage'
import RecordsPage from './pages/RecordsPage'
import RuleEditorPage from './pages/RuleEditorPage'

// SPA 路由：切換頁面不再整頁重載。管理端以 lazy 載入，學生首頁不下載管理端程式碼。
const AdminHomePage = lazy(() => import('./pages/AdminHomePage'))
const AdminRuleEditorPage = lazy(() => import('./pages/AdminRuleEditorPage'))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'))

function AdminRoute({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-[40svh] place-items-center py-10" role="status" aria-busy="true">
          <Spinner className="size-6" />
        </div>
      }
    >
      {children}
    </Suspense>
  )
}

export default function App() {
  const [location] = useLocation()
  const isAdmin = location.startsWith('/admin')

  // 登入者的主題偏好存在伺服器；localStorage 快取先提供首次繪製。
  useEffect(() => {
    let active = true
    void getPreferences()
      .then((preferences) => {
        if (active && (preferences.theme === 'light' || preferences.theme === 'dark')) {
          hydrateTheme(preferences.theme)
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  // 殼層在 App 只掛一次：切頁時 header／nav／深色模式不會重建。
  // 過場只包內容，固定元件留在 transform/filter 之外，否則 position: fixed 會被當成 absolute。
  const panel = (
    <PanelTransition triggerKey={location}>
      <Switch>
        <Route path="/grades">{() => <GradesPage />}</Route>
        <Route path="/plan">{() => <PlanPage />}</Route>
        <Route path="/records">{() => <RecordsPage />}</Route>
        <Route path="/rules/new">{() => <RuleEditorPage />}</Route>
        <Route path="/rules/:ruleId">{() => <RuleEditorPage />}</Route>
        <Route path="/admin/rules">
          {() => (
            <AdminRoute>
              <AdminRuleEditorPage />
            </AdminRoute>
          )}
        </Route>
        <Route path="/admin/users">
          {() => (
            <AdminRoute>
              <AdminUsersPage />
            </AdminRoute>
          )}
        </Route>
        <Route path="/admin">
          {() => (
            <AdminRoute>
              <AdminHomePage />
            </AdminRoute>
          )}
        </Route>
        <Route>{() => <ProgressPage />}</Route>
      </Switch>
    </PanelTransition>
  )

  if (isAdmin) {
    return (
      <AdminAccessGate>
        <StudentShell
          active={adminTabForPath(location)}
          navItems={adminNavItems}
          homeHref="/admin"
          label="管理端"
        >
          {panel}
        </StudentShell>
      </AdminAccessGate>
    )
  }

  return <StudentShell active={tabForPath(location)}>{panel}</StudentShell>
}
