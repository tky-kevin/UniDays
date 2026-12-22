import { useId } from "react"
import { Moon, Sun } from "lucide-react"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

export function ThemeSwitch({
  checked,
  onCheckedChange,
  withLabel = false,
  className,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  withLabel?: boolean
  className?: string
}) {
  const id = useId()
  return (
    <div
      className={cn(
        "flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-muted/60",
        className
      )}
    >
      <span
        className={cn(
          "grid size-7 place-items-center rounded-lg transition-all duration-200",
          checked
            ? "bg-sidebar-accent text-sidebar-foreground"
            : "bg-chart-3/20 text-chart-3"
        )}
      >
        {checked ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
      </span>
      {withLabel && (
        <Label htmlFor={id} className="flex-1 text-body font-medium">
          深色模式
        </Label>
      )}
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-label={withLabel ? undefined : "切換深色模式"}
       
      />
    </div>
  )
}
