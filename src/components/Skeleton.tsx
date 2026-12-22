import { Skeleton as UiSkeleton } from '@/components/ui/skeleton'

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-live="polite">
      <span className="sr-only">載入中</span>
      <UiSkeleton className="h-8 w-1/2 rounded-lg" aria-hidden="true" />
      {Array.from({ length: rows }, (_, index) => (
        <UiSkeleton className="h-16 rounded-xl" aria-hidden="true" key={index} />
      ))}
    </div>
  )
}
