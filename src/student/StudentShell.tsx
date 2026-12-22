import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'wouter'
import { AppTabs } from '@/components/layout/AppTabs'
import { GlobalSearchDialog, SearchTrigger } from '@/components/GlobalSearch'
import { navItems as defaultNavItems } from '@/components/layout/navigation'
import type { NavItem } from '@/components/layout/navigation'
import { AccountMenu } from '@/components/AccountMenu'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export type StudentSection = 'progress' | 'plan' | 'records' | 'grades'

function Wordmark({ className }: { className?: string }) {
  return <span className={cn('text-logo', className)}>UniDays</span>
}

export default function StudentShell({
  active,
  children,
  navItems = defaultNavItems,
  homeHref = '/',
  label,
}: {
  active: string
  children: ReactNode
  navItems?: readonly NavItem[]
  homeHref?: string
  label?: string
}) {
  const [, setLocation] = useLocation()
  const [searchOpen, setSearchOpen] = useState(false)
  const tab = active

  const navigate = (href: string) => setLocation(href)
  const pathFor = (key: string) => navItems.find((item) => item.key === key)?.href ?? homeHref

  // Ctrl/⌘ K 隨時開啟全局搜尋，包含手機版與管理端殼層。
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="min-h-svh">
      <a className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-background focus:px-3 focus:py-2" href="#main-content">
        跳到主要內容
      </a>

      {/* Desktop top bar */}
      <header className="app-header sticky top-0 z-30 hidden h-[var(--app-header-height)] grid-cols-[auto_1fr_auto] items-center gap-6 border-b border-border/70 px-6 lg:grid xl:px-10">
        <Link href={homeHref} className="flex items-center gap-2" aria-label="UniDays 首頁">
          <Wordmark />
          {label ? <Badge variant="secondary">{label}</Badge> : null}
        </Link>
        <AppTabs
          items={navItems}
          value={tab}
          onValueChange={(next) => navigate(pathFor(next))}
          className="justify-self-center"
        />
        <div className="flex items-center justify-end gap-1">
          <SearchTrigger onClick={() => setSearchOpen(true)} />
          <AccountMenu />
        </div>
      </header>

      {/* Mobile top bar */}
      <header className="app-header sticky top-0 z-30 flex h-[var(--app-header-height)] items-center justify-between border-b border-border/70 px-4 lg:hidden">
        <Link href={homeHref} className="flex items-center gap-2" aria-label="UniDays 首頁">
          <Wordmark />
          {label ? <Badge variant="secondary">{label}</Badge> : null}
        </Link>
        <div className="flex items-center gap-1">
          <SearchTrigger variant="mobile" onClick={() => setSearchOpen(true)} />
          <AccountMenu />
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[var(--app-main-max-width)] px-[var(--app-main-padding-x)] pt-[var(--app-main-padding-top)] pb-28 sm:pb-28 lg:pb-14"
      >
        {children}
      </main>

      {/* Floating mobile tab bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+14px)] z-30 flex justify-center px-3 lg:hidden">
        <AppTabs
          items={navItems}
          variant="stacked"
          value={tab}
          onValueChange={(next) => navigate(pathFor(next))}
          className="pointer-events-auto w-full"
          listClassName="border border-border/70"
        />
      </div>

      <GlobalSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        items={navItems}
        onNavigate={navigate}
      />
    </div>
  )
}
