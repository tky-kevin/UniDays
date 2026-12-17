import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { Skeleton } from './components/Skeleton'
import ProgressPage from './pages/ProgressPage'
import RecordsPage from './pages/RecordsPage'
import PlanPage from './pages/PlanPage'

// 學生端與管理端共用同一個 SPA；管理端用 lazy 載入，避免學生首頁下載管理端程式碼。
const AdminHomePage = lazy(() => import('./pages/AdminHomePage'))
const AdminValidatePage = lazy(() => import('./pages/AdminValidatePage'))
const AdminReviewPage = lazy(() => import('./pages/AdminReviewPage'))

// 沒有 router 依賴，直接讀 pathname；`/admin/*` 與 `/` 都由 static fallback 回 index.html。
function currentPath(): string {
  if (typeof window === 'undefined') return '/'
  return window.location.pathname.replace(/\/+$/, '') || '/'
}

function AdminRoute({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="page-width admin-main">
          <Skeleton />
        </main>
      }
    >
      {children}
    </Suspense>
  )
}

export default function App() {
  const path = currentPath()

  if (path === '/records') return <RecordsPage />
  if (path === '/plan') return <PlanPage />
  if (path === '/admin') {
    return (
      <AdminRoute>
        <AdminHomePage />
      </AdminRoute>
    )
  }
  if (path === '/admin/validate') {
    return (
      <AdminRoute>
        <AdminValidatePage />
      </AdminRoute>
    )
  }
  if (path === '/admin/review') {
    return (
      <AdminRoute>
        <AdminReviewPage />
      </AdminRoute>
    )
  }
  if (path.startsWith('/admin')) {
    return (
      <AdminRoute>
        <AdminHomePage />
      </AdminRoute>
    )
  }
  return <ProgressPage />
}
