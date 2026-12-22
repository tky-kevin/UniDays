import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import {
  ArrowRight,
  Clock,
  CornerDownLeft,
  LoaderCircle,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react'
import { searchCourses, type CourseSummary } from '@/api/courses'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Overline } from '@/components/ui/typography'
import { getPreferences, patchPreferences } from '@/api/preferences'
import { useTheme } from '@/design-system/theme'
import { cn } from '@/lib/utils'
import type { NavItem } from './layout/navigation'

const RECENT_SEARCH_KEY = 'unidays-recent-searches'
const MAX_RECENT = 6

interface PaletteItem {
  id: string
  label: string
  description?: string
  icon: React.ComponentType<{ className?: string }>
  onSelect: () => void
}

interface PaletteGroup {
  id: string
  title: string
  items: PaletteItem[]
  loading?: boolean
  error?: boolean
  action?: ReactNode
}

function readRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCH_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '').slice(0, MAX_RECENT)
      : []
  } catch {
    return []
  }
}

function writeRecentSearches(items: readonly string[]): void {
  try {
    window.localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(items))
  } catch {
    // 隱私模式或儲存空間不足時仍可用，只是不記住最近搜尋。
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function Highlight({ text, query }: { text: string; query: string }) {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeRegExp)
  if (tokens.length === 0) return <>{text}</>
  const pattern = new RegExp(`(${tokens.join('|')})`, 'gi')
  const parts = text.split(pattern)
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="rounded-sm bg-primary/12 px-0.5 text-foreground">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  )
}

function scoreText(fields: readonly string[], query: string): number {
  const q = query.trim().toLowerCase()
  if (!q) return 1
  const tokens = q.split(/\s+/).filter(Boolean)
  const lowered = fields.map((field) => field.toLowerCase())
  if (!tokens.every((token) => lowered.some((field) => field.includes(token)))) return 0

  let score = 30
  for (const field of lowered) {
    if (field === q) score = Math.max(score, 100)
    else if (field.startsWith(q)) score = Math.max(score, 75)
    else if (field.includes(q)) score = Math.max(score, 50)
  }
  return score
}

function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
}

/** 頁首的搜尋入口：桌機顯示快捷鍵提示，手機只顯示圖示。 */
export function SearchTrigger({
  onClick,
  variant = 'desktop',
}: {
  onClick: () => void
  variant?: 'desktop' | 'mobile'
}) {
  if (variant === 'mobile') {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onClick}
        aria-label="搜尋功能"
        aria-keyshortcuts="Meta+K Control+K"
        title="搜尋功能（Ctrl/⌘ K）"
      >
        <Search className="size-4" />
      </Button>
    )
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onClick}
      aria-label="搜尋功能"
      aria-keyshortcuts="Meta+K Control+K"
      className="h-9 gap-2 px-2.5 text-muted-foreground hover:text-foreground xl:w-56 xl:justify-start"
    >
      <Search className="size-4 shrink-0" />
      <span className="hidden flex-1 text-left xl:inline">搜尋功能、課程…</span>
      <span className="hidden font-sans text-caption opacity-70 xl:inline">
        {isMacPlatform() ? '⌘K' : 'Ctrl K'}
      </span>
    </Button>
  )
}

/**
 * 全域搜尋：頁面導覽、課程主檔、主題切換、最近搜尋與鍵盤操作。
 * 由 StudentShell 控制 open，讓桌機與手機入口共用同一個對話框與快捷鍵。
 */
export function GlobalSearchDialog({
  open,
  onOpenChange,
  items,
  onNavigate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: readonly NavItem[]
  onNavigate: (href: string) => void
}) {
  const [theme, setTheme] = useTheme()
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [recent, setRecent] = useState<string[]>(() => readRecentSearches())
  const [courses, setCourses] = useState<CourseSummary[]>([])
  const [courseState, setCourseState] = useState<'idle' | 'loading' | 'error'>('idle')
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // 最近搜尋是帳號偏好：向伺服器載入，localStorage 只做離線快取。
  useEffect(() => {
    let active = true
    void getPreferences()
      .then((preferences) => {
        if (!active || !Array.isArray(preferences.recentSearches)) return
        const next = preferences.recentSearches
          .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
          .slice(0, MAX_RECENT)
        setRecent(next)
        writeRecentSearches(next)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  // 開啟期間即時搜尋課程；輸入太短不查，避免一打開就打 API。
  useEffect(() => {
    if (!open) return
    const q = query.trim()
    if (q.length < 2) {
      setCourses([])
      setCourseState('idle')
      return
    }
    let cancelled = false
    setCourseState('loading')
    const timer = window.setTimeout(() => {
      searchCourses({ q, limit: 5 })
        .then((result) => {
          if (cancelled) return
          setCourses(Array.isArray(result.items) ? result.items : [])
          setCourseState('idle')
        })
        .catch(() => {
          if (cancelled) return
          setCourses([])
          setCourseState('error')
        })
    }, 220)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  const pushRecent = (term: string) => {
    const normalized = term.trim()
    if (!normalized) return
    const next = [normalized, ...recent.filter((item) => item !== normalized)].slice(0, MAX_RECENT)
    setRecent(next)
    writeRecentSearches(next)
    void patchPreferences({ recentSearches: next }).catch(() => undefined)
  }

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next)
    if (!next) {
      setQuery('')
      setActiveIndex(0)
      setCourses([])
      setCourseState('idle')
    }
  }

  const choose = (run: () => void) => {
    pushRecent(query)
    setQuery('')
    setActiveIndex(0)
    onOpenChange(false)
    run()
  }

  const groups = useMemo<PaletteGroup[]>(() => {
    const q = query.trim()
    const next: PaletteGroup[] = []

    if (!q) {
      if (recent.length > 0) {
        next.push({
          id: 'recent',
          title: '最近搜尋',
          action: (
            <button
              type="button"
              className="rounded px-1.5 py-0.5 text-caption text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              onClick={() => {
                setRecent([])
                writeRecentSearches([])
                void patchPreferences({ recentSearches: [] }).catch(() => undefined)
              }}
            >
              清除
            </button>
          ),
          items: recent.map((term, index) => ({
            id: `recent-${term}-${index}`,
            label: term,
            description: '按 Enter 重新搜尋',
            icon: Clock,
            onSelect: () => {
              setQuery(term)
              inputRef.current?.focus()
            },
          })),
        })
      }
    }

    const actionItems: PaletteItem[] = [
      {
        id: 'theme-light',
        label: '淺色模式',
        description: theme === 'light' ? '目前使用中' : '套用明亮外觀，並記住選擇',
        icon: Sun,
        onSelect: () => choose(() => setTheme('light')),
      },
      {
        id: 'theme-dark',
        label: '深色模式',
        description: theme === 'dark' ? '目前使用中' : '套用深色外觀，並記住選擇',
        icon: Moon,
        onSelect: () => choose(() => setTheme('dark')),
      },
    ]
    const matchedActions = q
      ? actionItems
          .map((item) => ({
            item,
            score: scoreText(
              [item.label, item.description ?? '', '主題', '外觀', 'theme', 'light', 'dark'].filter(Boolean),
              q,
            ),
          }))
          .filter((entry) => entry.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((entry) => entry.item)
      : actionItems

    const matchedNav = items
      .map((item) => ({
        item,
        score: scoreText(
          [item.label, item.short, item.description, ...(item.keywords ?? [])],
          q,
        ),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label, 'zh-Hant'))
      .map((entry) => entry.item)

    const navItems: PaletteItem[] = matchedNav.map((item) => {
      const Icon = item.icon
      return {
        id: `nav-${item.key}`,
        label: item.label,
        description: item.description,
        icon: Icon,
        onSelect: () => choose(() => onNavigate(item.href)),
      }
    })

    if (navItems.length > 0) {
      next.push({
        id: 'nav',
        title: q ? '頁面與功能' : '所有頁面',
        items: navItems,
      })
    }

    if (q.length >= 2) {
      const courseItems: PaletteItem[] = courses.map((course) => ({
        id: `course-${course.courseCode}`,
        label: course.courseName,
        description: `${course.courseCode} · ${course.credits} 學分${course.department ? ` · ${course.department}` : ''}`,
        icon: Search,
        onSelect: () => choose(() => onNavigate(`/plan?q=${encodeURIComponent(course.courseCode)}`)),
      }))
      if (courseState === 'loading' || courseItems.length > 0 || courseState === 'error') {
        next.push({
          id: 'courses',
          title: '課程',
          items: courseItems,
          loading: courseState === 'loading' && courseItems.length === 0,
          error: courseState === 'error',
        })
      }
    }

    if (matchedActions.length > 0) {
      next.push({
        id: 'actions',
        title: '快速動作',
        items: matchedActions,
      })
    }

    return next
  }, [courses, courseState, items, query, recent, theme])

  const flatItems = useMemo(() => groups.flatMap((group) => group.items), [groups])
  const currentIndex = flatItems.length === 0 ? -1 : Math.min(activeIndex, flatItems.length - 1)
  const indexById = useMemo(() => new Map(flatItems.map((item, index) => [item.id, index])), [flatItems])

  useEffect(() => {
    if (!open || currentIndex < 0) return
    const node = listRef.current?.querySelector<HTMLElement>(`[data-result-index="${currentIndex}"]`)
    node?.scrollIntoView?.({ block: 'nearest' })
  }, [currentIndex, open])

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (flatItems.length > 0) setActiveIndex((currentIndex + 1) % flatItems.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (flatItems.length > 0) setActiveIndex((currentIndex - 1 + flatItems.length) % flatItems.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      flatItems[currentIndex]?.onSelect()
    }
  }

  const noResults =
    query.trim().length > 0 &&
    flatItems.length === 0 &&
    courseState !== 'loading' &&
    !groups.some((group) => group.error)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        scrollable={false}
        showCloseButton={false}
        className="top-[12%] translate-y-0 gap-0 p-0! sm:top-[14%]"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          inputRef.current?.focus()
        }}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>快速搜尋</DialogTitle>
          <DialogDescription>搜尋頁面、功能、課程與快速動作</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2.5 border-b px-4 py-3 sm:px-5">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜尋頁面、功能、課程…"
            aria-label="搜尋頁面、功能、課程"
            className="h-9 border-0 bg-transparent px-0 text-body shadow-none focus-visible:ring-0"
          />
          {query ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              aria-label="清除搜尋"
            >
              <X className="size-3.5" />
            </Button>
          ) : null}
          <kbd className="shrink-0 rounded border bg-muted px-1.5 py-0.5 text-caption text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div
          ref={listRef}
          className="m-1.5 mt-0 max-h-[min(58svh,26rem)] overflow-y-auto overscroll-contain rounded-lg p-2 [scrollbar-gutter:stable]"
        >
          {noResults ? (
            <div className="px-3 py-10 text-center">
              <p className="text-body font-medium">找不到「{query.trim()}」</p>
              <p className="mt-1 text-caption text-muted-foreground">
                試試「課表」、「成績」、「規則」或課程名稱。
              </p>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.id} className="mb-2 last:mb-0">
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <Overline>{group.title}</Overline>
                  {group.action}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const index = indexById.get(item.id) ?? -1
                    const active = index === currentIndex
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-result-index={index}
                        onMouseMove={() => {
                          if (index >= 0) setActiveIndex(index)
                        }}
                        onClick={item.onSelect}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors outline-none',
                          active ? 'bg-primary/8 text-foreground' : 'text-foreground/80 hover:bg-muted/60',
                        )}
                      >
                        <span
                          className={cn(
                            'grid size-9 shrink-0 place-items-center rounded-lg border border-border/60 transition-colors',
                            active
                              ? 'bg-card text-foreground shadow-xs'
                              : 'bg-muted/50 text-muted-foreground',
                          )}
                        >
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body font-medium">
                            <Highlight text={item.label} query={query} />
                          </span>
                          {item.description ? (
                            <span className="mt-0.5 block truncate text-caption text-muted-foreground">
                              <Highlight text={item.description} query={query} />
                            </span>
                          ) : null}
                        </span>
                        {active ? (
                          <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/50" />
                        )}
                      </button>
                    )
                  })}
                  {group.loading ? (
                    <p
                      className="flex items-center gap-2 px-2.5 py-2.5 text-caption text-muted-foreground"
                      role="status"
                    >
                      <LoaderCircle className="size-3.5 animate-spin" />
                      正在搜尋課程…
                    </p>
                  ) : null}
                  {group.error ? (
                    <p className="px-2.5 py-2.5 text-caption text-muted-foreground">
                      課程搜尋暫時無法使用，仍可搜尋頁面與功能。
                    </p>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t bg-muted/30 px-4 py-2 text-caption text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <kbd className="rounded border bg-card px-1">↑</kbd>
            <kbd className="rounded border bg-card px-1">↓</kbd>
            選擇
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="rounded border bg-card px-1">↵</kbd>
            前往
          </span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <kbd className="rounded border bg-card px-1">{isMacPlatform() ? '⌘K' : 'Ctrl K'}</kbd>
            隨時開啟
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
