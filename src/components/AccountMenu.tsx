import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { GraduationCap, LogIn, LogOut, Moon, Settings, ShieldCheck, Sun, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { getProfile } from '@/api/profile'
import type { ProfileData } from '@/api/profile'
import {
  canAccessAdmin,
  fetchIdentitySources,
  resolveEffectiveIdentity,
  type SessionResponse,
} from '@/api/identity'
import { useTheme } from '@/design-system/theme'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { AccountSettingsDialog } from './AccountSettingsDialog'
import { SyncDialog } from './SyncDialog'
import { DEMO_IDENTITY_LABELS, type DemoResponse } from './demoIdentities'

function roleLabel(role: 'student' | 'admin' | 'sysadmin'): string {
  if (role === 'sysadmin') return '最高管理員'
  if (role === 'admin') return '管理員'
  return '學生'
}

/**
 * 學生端頁首的帳號選單：顯示目前生效的身分（Google session／Demo 身分／未登入），
 * 提供登入、登出、管理端入口，以及非 production 的 Demo 身分切換。
 *
 * 生效順序與後端 resolveIdentity() 一致：有效的 Demo cookie → Google session → 非 production
 * 的 DEV_USER_SUB 替身。GET /auth/demo 的 source 告訴前端是否有明確的 Demo cookie。
 */
export function AccountMenu() {
  const [theme, changeTheme] = useTheme()
  const [location] = useLocation()
  const inAdmin = location.startsWith('/admin')
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<SessionResponse | null>(null)
  const [demo, setDemo] = useState<DemoResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [syncOpen, setSyncOpen] = useState(false)

  const refreshProfile = useCallback(async () => {
    try {
      setProfile(await getProfile())
    } catch {
      // 未登入或個人資料暫時載入失敗時，選單仍以登入身分顯示。
    }
  }, [])

  useEffect(() => {
    function openSettings() {
      setSettingsOpen(true)
    }
    window.addEventListener('unidays:open-account-settings', openSettings)
    return () => window.removeEventListener('unidays:open-account-settings', openSettings)
  }, [])

  useEffect(() => {
    void refreshProfile()
    let cancelled = false
    void (async () => {
      const sources = await fetchIdentitySources()
      if (cancelled) return
      setSession(sources.session)
      setDemo(sources.demo)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [refreshProfile])

  // 身分優先序與後端一致：有效 Demo cookie 優先於 Google session。
  const active = resolveEffectiveIdentity(session, demo)

  const primaryLabel = active
    ? profile?.displayName?.trim() ||
      (active.kind === 'google' ? active.email : active.label)
    : ''
  const initial = active ? primaryLabel.trim().slice(0, 1).toUpperCase() : null
  const canAdmin = canAccessAdmin(active)

  async function switchDemo(sub: string) {
    if (busy || !demo || sub === demo.current) return
    setBusy(true)
    try {
      const response = await fetch('/auth/demo', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sub }),
      })
      if (!response.ok) throw new Error('switch failed')
      window.location.reload()
    } catch {
      setBusy(false)
      toast.error('切換 Demo 身分失敗，請稍後再試。')
    }
  }

  async function loginWithGoogle() {
    if (busy) return
    setBusy(true)
    try {
      // Demo cookie 會壓過 Google session；先清掉才能真的切回 Google 身分。
      await fetch('/auth/demo', { method: 'DELETE', credentials: 'same-origin' })
    } catch {
      // 忽略：production 沒有 demo 端點，直接前往 Google 登入即可。
    }
    window.location.href = '/auth/google/start'
  }

  async function logout() {
    if (busy) return
    setBusy(true)
    try {
      await Promise.all([
        fetch('/auth/session', { method: 'DELETE', credentials: 'same-origin' }),
        fetch('/auth/demo', { method: 'DELETE', credentials: 'same-origin' }),
      ])
    } finally {
      window.location.href = '/'
    }
  }

  let secondary = ''
  if (active?.kind === 'google') {
    secondary = `Google 帳號 · ${roleLabel(active.role)}`
  } else if (active?.kind === 'demo') {
    secondary = active.email ? `Demo 身分 · ${active.email}` : 'Demo 身分'
  }

  const avatarUrl = profile?.avatarUrl ?? null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          aria-label="帳號選單"
          title="帳號選單"
          disabled={loading}
        >
          {initial ? (
            <Avatar size="sm" className="size-7">
              {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
              <AvatarFallback className="bg-primary/10 text-caption font-semibold text-primary">{initial}</AvatarFallback>
            </Avatar>
          ) : (
            <UserRound className="size-4" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {loading ? (
          <div className="px-2 py-2 text-caption text-muted-foreground" role="status">
            載入帳號資訊…
          </div>
        ) : active ? (
          <>
            <div className="flex items-center gap-2.5 px-2 py-2">
              <Avatar className="size-9">
                {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
                <AvatarFallback className="bg-primary/10 text-body font-semibold text-primary">{initial}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-medium">{primaryLabel}</p>
                <p className="truncate text-caption text-muted-foreground">{secondary}</p>
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                <Settings /> 帳戶設定
              </DropdownMenuItem>
              {canAdmin ? (
                <DropdownMenuItem asChild>
                  <a href={inAdmin ? '/' : '/admin'}>
                    {inAdmin ? <GraduationCap /> : <ShieldCheck />}
                    {inAdmin ? '學生端' : '管理端'}
                  </a>
                </DropdownMenuItem>
              ) : null}
              {active.kind === 'google' ? (
                <DropdownMenuItem variant="destructive" disabled={busy} onSelect={() => void logout()}>
                  <LogOut /> 登出
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem disabled={busy} onSelect={() => void loginWithGoogle()}>
                  <LogIn /> 用 Google 登入
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2.5 px-2 py-2">
              <Avatar className="size-9">
                <AvatarFallback>
                  <UserRound className="size-4" />
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="text-body font-medium">尚未登入</p>
                <p className="text-caption text-muted-foreground">登入後才能同步個人資料</p>
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem disabled={busy} onSelect={() => void loginWithGoogle()}>
                <LogIn /> 用 Google 登入
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}

        {!loading ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>主題</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={theme}
              onValueChange={(value) => {
                if (value === 'light' || value === 'dark') changeTheme(value)
              }}
            >
              <DropdownMenuRadioItem value="light">
                <Sun /> 淺色模式
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark">
                <Moon /> 深色模式
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </>
        ) : null}

        {demo?.enabled && demo.identities.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Demo 身分（開發環境）</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={demo.current} onValueChange={(value) => void switchDemo(value)}>
              {demo.identities.map((identity) => (
                <DropdownMenuRadioItem key={identity.sub} value={identity.sub} disabled={busy}>
                  {DEMO_IDENTITY_LABELS[identity.sub] ?? identity.sub}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            {active?.kind === 'google' ? (
              <p className="px-1.5 pt-1 pb-1 text-caption leading-snug text-muted-foreground">
                切換後會改用 Demo 身分，直到你登出或重新以 Google 登入。
              </p>
            ) : null}
          </>
        ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <AccountSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onProfileChanged={setProfile}
        onChangeAccount={() => {
          setSettingsOpen(false)
          setSyncOpen(true)
        }}
      />
      {syncOpen ? (
        <SyncDialog
          startWithAccountEntry
          onClose={() => {
            setSyncOpen(false)
            setSettingsOpen(true)
            void refreshProfile()
          }}
          onSynced={() => void refreshProfile()}
        />
      ) : null}
    </>
  )
}
