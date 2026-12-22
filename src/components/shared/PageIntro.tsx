import * as React from "react"
import { cn } from "@/lib/utils"
import { H1, Muted } from "@/components/ui/typography"

export function PageIntro({
  title,
  description,
  actions,
  className,
}: {
  title: string
  description: string
  actions?: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className="min-w-0">
        <H1>{title}</H1>
        <Muted className="mt-1.5 max-w-2xl">{description}</Muted>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}
