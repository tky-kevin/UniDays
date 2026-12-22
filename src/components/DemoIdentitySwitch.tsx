import { useEffect, useState } from 'react'
import { DEMO_IDENTITY_LABELS, type DemoResponse } from './demoIdentities'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

/**
 * 只在非 production 顯示；切換後直接換頁，避免停留在沒有權限的頁面。
 * API 關閉時整顆元件不渲染，正式環境看不到。
 */
export function DemoIdentitySwitch() {
  const [data, setData] = useState<DemoResponse | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    fetch('/auth/demo', { credentials: 'same-origin' })
      .then(async (response) => (response.ok ? ((await response.json()) as { data: DemoResponse }).data : null))
      .then((next) => {
        if (active) setData(next)
      })
      .catch(() => {
        if (active) setData(null)
      })
    return () => {
      active = false
    }
  }, [])

  if (!data?.enabled) return null

  async function change(sub: string) {
    if (busy || sub === data?.current) return
    setBusy(true)
    try {
      const response = await fetch('/auth/demo', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sub }),
      })
      if (!response.ok) throw new Error('switch failed')
      window.location.href = sub === 'dev-student' ? '/' : '/admin'
    } catch {
      setBusy(false)
    }
  }

  const options =
    data.identities.some((identity) => identity.sub === data.current)
      ? data.identities
      : [{ sub: data.current, email: '', role: 'student' as const }, ...data.identities]

  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="demo-identity" className="hidden text-caption text-muted-foreground sm:inline">
        Demo 身分
      </Label>
      <Select value={data.current} disabled={busy} onValueChange={(value) => void change(value)}>
        <SelectTrigger
          id="demo-identity"
          size="sm"
          aria-label="Demo 身分"
          className="min-w-28 text-caption"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((identity) => (
            <SelectItem key={identity.sub} value={identity.sub}>
              {DEMO_IDENTITY_LABELS[identity.sub] ?? identity.sub}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
