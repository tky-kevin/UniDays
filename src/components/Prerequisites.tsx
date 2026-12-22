// 學生端共用前置條件提示：登入、選擇畢業規則、匯入修課紀錄等依賴狀態。
import type { ReactNode } from 'react'
import { AlertCircle, Check, Circle, LockKeyhole } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export function GoogleLoginCard({
  title = '請用 Google 登入',
  description = '登入後才能讀取與儲存你的個人資料、畢業進度與修課紀錄。',
}: {
  title?: string
  description?: string
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <LockKeyhole className="size-5" />
          </span>
          <div className="min-w-0">
            <CardTitle role="heading" aria-level={2}>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <a href="/auth/google/start">用 Google 登入</a>
        </Button>
      </CardContent>
    </Card>
  )
}

export interface SetupStep {
  label: string
  description?: ReactNode
  done: boolean
}

export function SetupRequiredCard({
  title,
  description,
  icon: Icon = AlertCircle,
  steps = [],
  children,
}: {
  title: string
  description: string
  icon?: LucideIcon
  steps?: readonly SetupStep[]
  children?: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning-foreground">
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <CardTitle role="heading" aria-level={2}>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {steps.length > 0 ? (
          <ol className="space-y-2.5">
            {steps.map((step) => (
              <li key={step.label} className="flex items-start gap-2.5">
                <span
                  className={cn(
                    'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full',
                    step.done ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {step.done ? <Check className="size-3" /> : <Circle className="size-3" />}
                </span>
                <div className="min-w-0">
                  <p className={cn('text-body font-medium', step.done ? 'text-foreground' : 'text-foreground')}>
                    {step.label}
                  </p>
                  {step.description ? (
                    <p className="mt-0.5 text-caption text-muted-foreground">{step.description}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        ) : null}
        {children}
      </CardContent>
    </Card>
  )
}
