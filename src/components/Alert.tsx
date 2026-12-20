import type { ReactNode } from 'react'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Alert as UiAlert, AlertDescription, AlertTitle } from '@/components/ui/alert'

const TONE = {
  info: 'border-info/30 bg-info/10 text-info-foreground [&_[data-slot=alert-description]]:text-info-foreground/90',
  warning: 'border-warning/30 bg-warning/10 text-warning-foreground [&_[data-slot=alert-description]]:text-warning-foreground/90',
  danger: 'border-destructive/30 bg-destructive/5 text-destructive [&_[data-slot=alert-description]]:text-foreground',
} as const

export function Alert({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warning' | 'danger'
  title: string
  children?: ReactNode
}) {
  return (
    <UiAlert
      variant={tone === 'danger' ? 'destructive' : 'default'}
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(TONE[tone])}
    >
      <Info />
      <AlertTitle>{title}</AlertTitle>
      {children ? <AlertDescription>{children}</AlertDescription> : null}
    </UiAlert>
  )
}
