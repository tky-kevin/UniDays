import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { PageIntro } from '@/components/shared/PageIntro'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import * as manageApi from '../api/adminManage'
import type { AdminManagedUser } from '../api/adminManage'
import { ProgressApiError } from '../data/mockProgress'

type View =
  | { status: 'loading' }
  | { status: 'ready'; users: AdminManagedUser[] }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }

function roleLabel(role: string): string {
  if (role === 'sysadmin') return '系統管理員'
  if (role === 'admin') return '管理員'
  return '學生'
}

export interface AdminUsersPageProps {
  api?: Pick<typeof manageApi, 'listAdminUsers' | 'setUserRole'>
}

export default function AdminUsersPage({ api = manageApi }: AdminUsersPageProps) {
  const [view, setView] = useState<View>({ status: 'loading' })
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    document.title = '帳號管理｜UniDays（管理端）'
  }, [])

  useEffect(() => {
    let active = true
    setView({ status: 'loading' })
    api
      .listAdminUsers()
      .then((data) => {
        if (active) setView({ status: 'ready', users: data.users })
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && (error.code === 'AUTH_FORBIDDEN' || error.code === 'AUTH_REQUIRED')) {
          setView({
            status: 'forbidden',
            message: error.code === 'AUTH_REQUIRED' ? '請先登入系統管理員帳號。' : '只有系統管理員可以指派管理員。',
          })
        } else {
          setView({ status: 'error', message: error instanceof Error ? error.message : '無法載入使用者清單。' })
        }
      })
    return () => {
      active = false
    }
  }, [api])

  const filtered = useMemo(() => {
    if (view.status !== 'ready') return []
    const keyword = query.trim().toLowerCase()
    if (!keyword) return view.users
    return view.users.filter((user) =>
      `${user.email} ${user.googleSub} ${user.role}`.toLowerCase().includes(keyword),
    )
  }, [view, query])

  async function updateRole(user: AdminManagedUser, role: 'student' | 'admin') {
    if (busyId) return
    setBusyId(user.userId)
    try {
      const updated = await api.setUserRole(user.userId, role)
      setView((current) =>
        current.status === 'ready'
          ? {
              status: 'ready',
              users: current.users.map((entry) =>
                entry.userId === user.userId ? { ...entry, role: updated.role } : entry,
              ),
            }
          : current,
      )
      toast.success(`${user.email} 已設為 ${roleLabel(role)}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新角色失敗。')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <PageIntro
        title="帳號管理"
        description="系統管理員可將任何已登入過的帳號指派為管理員或改回學生。"
      />

      {view.status === 'loading' ? (
        <Card>
          <CardContent className="py-10 text-center text-body text-muted-foreground" role="status" aria-busy="true">
            載入中…
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'forbidden' || view.status === 'error' ? (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              {view.status === 'forbidden' ? '沒有權限' : '載入失敗'}
            </CardTitle>
            <CardDescription>{view.message}</CardDescription>
          </CardHeader>
          {view.status === 'error' ? (
            <CardContent>
              <Button variant="outline" onClick={() => window.location.reload()}>
                重新載入
              </Button>
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      {view.status === 'ready' ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <CardTitle>使用者</CardTitle>
                <CardDescription>共 {view.users.length} 個帳號；變更會立即生效。</CardDescription>
              </div>
              <div className="w-full space-y-1.5 sm:w-72">
                <Label htmlFor="user-search">搜尋帳號</Label>
                <Input
                  id="user-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Email 或 Google sub"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>帳號</TableHead>
                  <TableHead>角色</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((user) => (
                  <TableRow key={user.userId}>
                    <TableCell>
                      <p className="text-body font-medium">{user.email}</p>
                      <p className="numeric text-caption text-muted-foreground">{user.googleSub}</p>
                    </TableCell>
                    <TableCell>
                      {user.role === 'sysadmin' ? (
                        <Badge variant="secondary">系統管理員</Badge>
                      ) : (
                        <Select
                          value={user.role === 'admin' ? 'admin' : 'student'}
                          onValueChange={(value) => {
                            if (value === 'admin' || value === 'student') void updateRole(user, value)
                          }}
                          disabled={busyId === user.userId}
                        >
                          <SelectTrigger aria-label={`角色 ${user.email}`} className="w-36">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="student">學生</SelectItem>
                            <SelectItem value="admin">管理員</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-body text-muted-foreground">找不到符合的帳號。</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
