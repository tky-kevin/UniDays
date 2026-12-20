// 管理端規則列表：官方與學生規則共用；管理員可建立官方草稿、複製、刪除（含學生公開規則）。
import { useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { toast } from 'sonner'
import { Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { PageIntro } from '@/components/shared/PageIntro'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import * as manageApi from '../api/adminManage'
import type { AdminManagedRule } from '../api/adminManage'
import { ProgressApiError } from '../data/mockProgress'

function formatTime(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
}

export interface AdminHomePageProps {
  api?: Pick<typeof manageApi, 'listManagedRules' | 'copyManagedRule' | 'deleteManagedRule'>
}

export default function AdminHomePage({ api = manageApi }: AdminHomePageProps) {
  const [, navigate] = useLocation()
  const [rules, setRules] = useState<AdminManagedRule[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [message, setMessage] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [ownerFilter, setOwnerFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    document.title = '規則管理｜UniDays（管理端）'
  }, [])

  useEffect(() => {
    let active = true
    setState('loading')
    api
      .listManagedRules()
      .then((data) => {
        if (!active) return
        setRules(data.items)
        setState('ready')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setState('error')
        setMessage(reason instanceof ProgressApiError ? reason.message : '無法載入規則清單。')
      })
    return () => {
      active = false
    }
  }, [api, reloadKey])

  const filtered = rules.filter((rule) => {
    if (ownerFilter === 'official' && !rule.isOfficial) return false
    if (ownerFilter === 'student' && rule.isOfficial) return false
    if (statusFilter !== 'all' && rule.status !== statusFilter) return false
    const keyword = query.trim().toLowerCase()
    if (!keyword) return true
    return `${rule.name} ${rule.school ?? ''} ${rule.ownerEmail ?? ''}`.toLowerCase().includes(keyword)
  })

  async function handleCopy(rule: AdminManagedRule) {
    setBusyId(rule.id)
    try {
      const created = await api.copyManagedRule(rule.id)
      toast.success(`已建立副本草稿：${created.rule.name}`)
      navigate(`/admin/rules?id=${encodeURIComponent(created.rule.id)}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '建立副本失敗。')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(rule: AdminManagedRule) {
    setBusyId(rule.id)
    try {
      await api.deleteManagedRule(rule.id)
      toast.success(`已刪除規則：${rule.name}`)
      setReloadKey((key) => key + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '刪除規則失敗。')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <PageIntro
        title="規則管理"
        description="官方規則與學生自訂規則共用同一份格式。已發布規則唯讀，只能刪除或建立副本成新草稿；修改後手動刪除舊規則。"
        actions={
          <Button size="sm" onClick={() => navigate('/admin/rules?new=1')}>
            <Plus className="size-4" /> 新增官方規則
          </Button>
        }
      />

      {state === 'loading' ? (
        <Card>
          <CardContent className="py-10 text-center text-body text-muted-foreground" role="status" aria-busy="true">
            載入中…
          </CardContent>
        </Card>
      ) : null}

      {state === 'error' ? (
        <Card>
          <CardHeader>
            <CardTitle>無法載入規則</CardTitle>
            <CardDescription>{message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)}>重新載入</Button>
          </CardContent>
        </Card>
      ) : null}

      {state === 'ready' ? (
        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <CardTitle>規則列表</CardTitle>
                <CardDescription>共 {rules.length} 份；顯示 {filtered.length} 份。發布後內容不可再修改。</CardDescription>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="relative w-56">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜尋名稱、學校、擁有者"
                    aria-label="搜尋規則"
                    className="pl-8"
                  />
                </div>
                <Select value={ownerFilter} onValueChange={setOwnerFilter}>
                  <SelectTrigger className="w-32" aria-label="篩選來源"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部來源</SelectItem>
                    <SelectItem value="official">官方規則</SelectItem>
                    <SelectItem value="student">學生規則</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-32" aria-label="篩選狀態"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部狀態</SelectItem>
                    <SelectItem value="draft">草稿</SelectItem>
                    <SelectItem value="published">已發布</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-body text-muted-foreground">沒有符合條件的規則。</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>規則</TableHead>
                      <TableHead>來源</TableHead>
                      <TableHead>擁有者</TableHead>
                      <TableHead>狀態</TableHead>
                      <TableHead className="text-right">總學分／及格</TableHead>
                      <TableHead>更新時間</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((rule) => (
                      <TableRow key={rule.id}>
                        <TableCell>
                          <p className="text-body font-medium">{rule.name}</p>
                          <p className="text-caption text-muted-foreground">
                            {rule.school ?? '未指定學校'}・{rule.categoryCount} 個分類・{rule.checklistCount} 項門檻
                            {rule.baseRuleName ? `・副本源自 ${rule.baseRuleName}` : ''}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge variant={rule.isOfficial ? 'default' : 'secondary'}>
                            {rule.isOfficial ? '官方' : '學生'}
                          </Badge>
                          {rule.isOfficial ? null : (
                            <Badge variant="outline" className="ml-1">
                              {rule.visibility === 'public' ? '公開' : '私人'}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-caption">{rule.ownerEmail ?? '平台'}</TableCell>
                        <TableCell>
                          <Badge
                            variant="secondary"
                            className={rule.status === 'published' ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning-foreground'}
                          >
                            {rule.status === 'published' ? '已發布' : '草稿'}
                          </Badge>
                        </TableCell>
                        <TableCell className="numeric text-right">
                          {rule.totalCredits}／{rule.passingScore}
                        </TableCell>
                        <TableCell className="text-caption text-muted-foreground">{formatTime(rule.updatedAt)}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`檢視或編輯 ${rule.name}`}
                              onClick={() => navigate(`/admin/rules?id=${encodeURIComponent(rule.id)}`)}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`建立 ${rule.name} 副本`}
                              disabled={busyId === rule.id}
                              onClick={() => void handleCopy(rule)}
                            >
                              <Copy className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`刪除 ${rule.name}`}
                              disabled={busyId === rule.id}
                              onClick={() => void handleDelete(rule)}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
