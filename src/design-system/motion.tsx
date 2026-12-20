import * as React from "react"
import {
  AnimatePresence,
  animate,
  motion,
  useReducedMotion,
  type HTMLMotionProps,
} from "framer-motion"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"
import { easeOut, staggerContainer, staggerItem, tabPanel } from "./animations"

/* ------------------------------------------------------------------
   Reveal — scroll-triggered entrance
   ------------------------------------------------------------------ */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 12,
  ...props
}: HTMLMotionProps<"div"> & { delay?: number; y?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.36, ease: easeOut, delay }}
      {...props}
    >
      {children}
    </motion.div>
  )
}

/* ------------------------------------------------------------------
   Stagger — parent / item list choreography
   ------------------------------------------------------------------ */
export function Stagger({
  children,
  className,
  stagger = 0.05,
  delay = 0,
  ...props
}: HTMLMotionProps<"div"> & { stagger?: number; delay?: number }) {
  return (
    <motion.div
      className={className}
      variants={staggerContainer(stagger, delay)}
      initial="hidden"
      animate="show"
      exit="exit"
      {...props}
    >
      {children}
    </motion.div>
  )
}

export function StaggerItem({
  children,
  className,
  ...props
}: HTMLMotionProps<"div">) {
  return (
    <motion.div className={className} variants={staggerItem} {...props}>
      {children}
    </motion.div>
  )
}

/* ------------------------------------------------------------------
   Presence — keyed content / tab panel cross-fades
   ------------------------------------------------------------------ */
export function PanelTransition({
  children,
  triggerKey,
  className,
}: {
  children: React.ReactNode
  triggerKey: React.Key
  className?: string
}) {
  const reduce = useReducedMotion()
  // 不用 mode="wait"：舊頁淡出到新頁掛上之間會有一段完全空白。
  // 直接以 key 重新掛載新頁並做柔和進場，舊頁同時卸載，畫面不會空掉。
  return (
    <motion.div
      key={triggerKey}
      className={className}
      data-panel-transition=""
      variants={reduce ? undefined : tabPanel}
      initial={reduce ? false : 'hidden'}
      animate={reduce ? undefined : 'show'}
      transition={reduce ? { duration: 0 } : undefined}
    >
      {children}
    </motion.div>
  )
}

export function FadePresence({ children }: { children: React.ReactNode }) {
  return <AnimatePresence mode="popLayout">{children}</AnimatePresence>
}

/* ------------------------------------------------------------------
   CountUp — animated numeric readout
   ------------------------------------------------------------------ */
export function CountUp({
  value,
  decimals = 0,
  duration = 1.1,
  delay = 0,
  prefix = "",
  suffix = "",
  className,
}: {
  value: number
  decimals?: number
  duration?: number
  delay?: number
  prefix?: string
  suffix?: string
  className?: string
}) {
  const reduce = useReducedMotion()
  const [display, setDisplay] = React.useState(0)
  // 從目前顯示值接著插值：切換情境時不會跳回 0 重跑，數字看起來才連續。
  const current = React.useRef(0)

  React.useEffect(() => {
    if (reduce) {
      current.current = value
      setDisplay(value)
      return
    }
    const controls = animate(current.current, value, {
      duration,
      delay,
      ease: easeOut,
      onUpdate: (latest) => {
        current.current = latest
        setDisplay(latest)
      },
    })
    return () => controls.stop()
  }, [value, duration, delay, reduce])

  const formatted = display.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })

  return (
    <span className={cn("numeric", className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  )
}

/* ------------------------------------------------------------------
   AnimatedProgress — wraps shadcn Progress with a fill transition
   ------------------------------------------------------------------ */
export function AnimatedProgress({
  value,
  delay = 0,
  duration = 1.15,
  className,
  style,
  ...props
}: React.ComponentProps<typeof Progress> & {
  delay?: number
  duration?: number
}) {
  const reduce = useReducedMotion()
  const [display, setDisplay] = React.useState(reduce ? (value ?? 0) : 0)
  const mounted = React.useRef(reduce)

  React.useEffect(() => {
    const target = value ?? 0
    if (reduce || mounted.current) {
      // 後續更新交給 CSS transition，不再每幀 setState —— 這正是進度條「卡」的原因。
      setDisplay(target)
      return
    }
    const timer = window.setTimeout(() => {
      mounted.current = true
      setDisplay(target)
    }, delay * 1000)
    return () => window.clearTimeout(timer)
  }, [value, reduce, delay])

  return (
    <Progress
      value={display}
      style={{ '--progress-duration': `${duration}s`, ...style } as React.CSSProperties}
      className={cn(
        '[&_[data-slot=progress-indicator]]:transition-transform',
        '[&_[data-slot=progress-indicator]]:duration-[var(--progress-duration)]',
        '[&_[data-slot=progress-indicator]]:ease-out',
        className,
      )}
      {...props}
    />
  )
}

/* ------------------------------------------------------------------
   ProgressRing — SVG radial progress (visualization asset)
   ------------------------------------------------------------------ */
export function ProgressRing({
  value,
  size = 104,
  stroke = 10,
  color = "var(--primary)",
  trackColor = "var(--muted)",
  delay = 0,
  className,
  children,
  label,
}: {
  value: number
  size?: number
  stroke?: number
  color?: string
  trackColor?: string
  delay?: number
  className?: string
  children?: React.ReactNode
  /** 無障礙名稱；有給時外層會有 role="img"。 */
  label?: string
}) {
  const reduce = useReducedMotion()
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const [display, setDisplay] = React.useState(0)

  React.useEffect(() => {
    if (reduce) {
      setDisplay(value)
      return
    }
    const controls = animate(0, value, {
      duration: 1.2,
      delay,
      ease: easeOut,
      onUpdate: (latest) => setDisplay(latest),
    })
    return () => controls.stop()
  }, [value, delay, reduce])

  const offset = circumference - (display / 100) * circumference

  return (
    <div
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
      {...(label ? { role: 'img', 'aria-label': label } : {})}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: reduce ? 0 : 1.2, delay, ease: easeOut }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  )
}
