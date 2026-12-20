import { useEffect, useRef, useState } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { navItems as defaultNavItems } from "./navigation"
import type { NavItem } from "./navigation"

/**
 * Shared tab navigation for both breakpoints. Only the arrangement differs:
 * `inline` for desktop (icon beside label), `stacked` for the floating
 * mobile capsule (larger icon above a smaller label).
 */
export function AppTabs({
  value,
  onValueChange,
  variant = "inline",
  className,
  listClassName,
  items = defaultNavItems,
}: {
  value: string
  onValueChange: (tab: string) => void
  variant?: "inline" | "stacked"
  className?: string
  listClassName?: string
  items?: readonly NavItem[]
}) {
  const stacked = variant === "stacked"
  const reduce = useReducedMotion()
  const activeIndex = Math.max(0, items.findIndex((item) => item.key === value))
  const inset = stacked ? 6 : 4

  // Radix 在 mousedown 裡呼叫 currentTarget.focus()，瀏覽器會把這次程式化
  // focus 當成 :focus-visible，所以 shadcn 的 focus ring 會在滑鼠點擊時出現。
  // 改為只在使用者真的用鍵盤時，把 ring 畫在持久指示器上。
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const keyboardRef = useRef(false)

  useEffect(() => {
    // Tab 是從 nav 外按進來的，所以輸入模式要在視窗層追蹤。
    const onKey = () => {
      keyboardRef.current = true
    }
    const onPointer = () => {
      keyboardRef.current = false
      setKeyboardFocus(false)
    }
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("pointerdown", onPointer, true)
    return () => {
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("pointerdown", onPointer, true)
    }
  }, [])

  return (
    <Tabs
      value={value}
      onValueChange={(next) => onValueChange(next)}
      className={className}
    >
      <TabsList
        onKeyDown={() => setKeyboardFocus(true)}
        onFocusCapture={() => {
          if (keyboardRef.current) setKeyboardFocus(true)
        }}
        onPointerDown={() => setKeyboardFocus(false)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setKeyboardFocus(false)
          }
        }}
        className={cn(
          "relative isolate",
          stacked
            ? "app-tabbar-floating mx-auto h-auto w-full max-w-[380px] rounded-full px-1.5 py-1 group-data-horizontal/tabs:h-auto"
            : "h-10 rounded-xl p-1",
          listClassName
        )}
      >
        {/* 單一、始終存在的指示器：只移動位置，不再重新掛載，
            所以 shadow/ring 不會先跳到目標位置再補上背景。 */}
        <motion.span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute bg-[var(--tab-active)] shadow-sm",
            keyboardFocus
              ? "ring-2 ring-ring ring-offset-2 ring-offset-background"
              : "ring-1 ring-foreground/10",
            stacked ? "rounded-full" : "rounded-md",
          )}
          style={{
            left: inset,
            top: 4,
            bottom: 4,
            width: `calc((100% - ${inset * 2}px) / ${items.length})`,
          }}
          animate={{ x: `${activeIndex * 100}%` }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 30 }}
        />

        {items.map((item) => {
          const Icon = item.icon
          return (
            <TabsTrigger
              key={item.key}
              value={item.key}
              // shadcn 的 data-active 會在點擊瞬間把 bg/shadow/border 直接畫在目標按鈕上，
              // focus-visible 又會被 Radix 的程式化 focus 觸發亮起 outline；全部關掉，
              // 只讓上方那顆指示器和 keyboardFocus 狀態負責視覺。
              style={{
                backgroundColor: "transparent",
                boxShadow: "none",
                borderColor: "transparent",
                outline: "none",
              }}
              className={cn(
                "relative isolate z-0 transition-colors duration-200",
                stacked
                  ? "h-auto min-w-0 flex-1 flex-col gap-1 rounded-full px-2 py-2 text-overline whitespace-nowrap"
                  : "h-[calc(100%-1px)] gap-1.5 px-3.5",
                item.key === value ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className={cn("relative z-10", stacked ? "size-5" : "size-3.5")} />
              <span className="relative z-10 max-w-full truncate">{item.label}</span>
            </TabsTrigger>
          )
        })}
      </TabsList>
    </Tabs>
  )
}
