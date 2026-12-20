import { Card, CardContent } from '@/components/ui/card'
import { H2, Muted } from '@/components/ui/typography'

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <Card className="border-dashed bg-muted/30" aria-live="polite">
      <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
        <H2>{title}</H2>
        {description ? <Muted className="max-w-xl">{description}</Muted> : null}
      </CardContent>
    </Card>
  )
}
