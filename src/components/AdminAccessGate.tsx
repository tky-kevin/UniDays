import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation } from 'wouter'
import { canAccessAdmin, loadEffectiveIdentity } from '@/api/identity'
import { Spinner } from '@/components/ui/spinner'

/**
 * 管理端路由守門：學生（含未登入）進入 /admin/* 時自動導回學生首頁。
 * 確認身分前不掛載管理端頁面，避免先閃一下內容或先打管理 API。
 */
export function AdminAccessGate({ children }: { children: ReactNode }) {
  const [, setLocation] = useLocation()
  const [allowed, setAllowed] = useState(false)

  useEffect(() => {
    let cancelled = false
    void loadEffectiveIdentity()
      .then((identity) => {
        if (cancelled) return
        if (canAccessAdmin(identity)) {
          setAllowed(true)
          return
        }
        setLocation('/', { replace: true })
      })
      .catch(() => {
        if (!cancelled) setLocation('/', { replace: true })
      })
    return () => {
      cancelled = true
    }
  }, [setLocation])

  if (!allowed) {
    return (
      <div className="grid min-h-[40svh] place-items-center py-10" role="status" aria-busy="true">
        <Spinner className="size-6" />
      </div>
    )
  }

  return <>{children}</>
}
