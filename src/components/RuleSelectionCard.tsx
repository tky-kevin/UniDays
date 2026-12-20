// 學生端「選擇畢業規則」卡片：官方與公開學生規則唯讀；選用時自動建立並沿用個人副本。
import { useEffect, useState } from 'react'
import { GraduationCap, Search, Sparkles } from 'lucide-react'
import { useLocation } from 'wouter'
import { ProgressApiError } from '../data/mockProgress'
import { getRuleSelection, setRuleSelection } from '../api/ruleSelection'
import type { RuleSelectionResponse } from '../api/ruleSelection'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'

export interface RuleSelectionCardProps {
  loadSelection?: typeof getRuleSelection
  saveSelection?: typeof setRuleSelection
  onSelectionChange?: (selection: RuleSelectionResponse) => void
  onApplied?: (selection: RuleSelectionResponse) => void
}

function errorMessage(error: unknown): string {
  if (error instanceof ProgressApiError) return error.message
  return error instanceof Error ? error.message : '無法載入畢業規則。'
}

export function RuleSelectionCard({
  loadSelection = getRuleSelection,
  saveSelection = setRuleSelection,
  onSelectionChange,
  onApplied,
}: RuleSelectionCardProps) {
  const [, navigate] = useLocation()
  const [data, setData] = useState<RuleSelectionResponse | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'hidden' | 'error'>('loading')
  const [message, setMessage] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setState('loading')
    loadSelection(query.trim())
      .then((result) => {
        if (!active) return
        setData(result)
        setState('ready')
        onSelectionChange?.(result)
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setState('hidden')
        } else if (error instanceof ProgressApiError) {
          setMessage(errorMessage(error))
          setState('error')
        } else {
          setState('hidden')
        }
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSelection, query])

  async function choose(ruleId: string) {
    if (busyId) return
    setBusyId(ruleId)
    setMessage(null)
    try {
      const next = await saveSelection(ruleId)
      setData(next)
      setState('ready')
      if (next.copied || next.switchedToCopy) {
        setCopiedNotice(
          next.sourceRule
            ? `已建立個人副本並套用（來源：${next.sourceRule.name}）；官方規則保持唯讀。`
            : '已建立個人副本並套用。',
        )
      } else if (next.selected) {
        setCopiedNotice(`已套用「${next.selected.name}」。`)
      }
      onSelectionChange?.(next)
      onApplied?.(next)
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusyId(null)
    }
  }

  if (state === 'hidden') return null

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <GraduationCap className="size-5" /> 選擇畢業規則
            </CardTitle>
            <CardDescription>
              選用官方或公開規則時會自動建立你的個人副本；後續修改與規劃都不會影響官方規則。
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/rules/new')}>
            <Sparkles className="size-3.5" /> 自建規則
          </Button>
        </div>
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜尋規則名稱、學校或公開學生規則"
            className="pl-8"
            aria-label="搜尋畢業規則"
          />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {message ? (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-body text-destructive">
            {message}
          </p>
        ) : null}
        {copiedNotice ? (
          <p role="status" className="rounded-lg border border-success/40 bg-success/10 p-3 text-body">
            {copiedNotice}
          </p>
        ) : null}
        {state === 'loading' ? (
          <p className="py-6 text-center text-body text-muted-foreground" role="status" aria-busy="true">
            載入規則中…
          </p>
        ) : null}
        {state === 'ready' && data ? (
          data.available.length === 0 ? (
            <p className="py-6 text-center text-body text-muted-foreground">
              目前沒有符合的已發布規則，你可以自建一份個人規則。
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {data.available.map((rule) => {
                const isSelected = data.selected?.id === rule.id
                return (
                  <li key={rule.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-body font-medium">{rule.name}</p>
                        <Badge variant={rule.isOfficial ? 'default' : 'secondary'}>
                          {rule.isOfficial ? '官方' : '學生公開'}
                        </Badge>
                        {isSelected ? <Badge variant="outline">目前套用</Badge> : null}
                      </div>
                      <p className="mt-0.5 text-caption text-muted-foreground">
                        {rule.school ?? '未指定學校'}・總學分 {rule.totalCredits}・及格 {rule.passingScore} 分・
                        {rule.categoryCount} 個分類・{rule.checklistCount} 項門檻
                        {rule.ownerEmail ? `・分享者 ${rule.ownerEmail}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {isSelected ? (
                        <Button size="sm" variant="outline" onClick={() => navigate('/')}>前往進度</Button>
                      ) : (
                        <Button size="sm" disabled={busyId !== null} onClick={() => void choose(rule.id)}>
                          {busyId === rule.id ? '套用中…' : '套用'}
                        </Button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )
        ) : null}
      </CardContent>
    </Card>
  )
}
