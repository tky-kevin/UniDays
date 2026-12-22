"use client"

import * as React from "react"
import { Check, ChevronsUpDown, Plus, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export interface ComboboxOption {
  value: string
  label?: string
  keywords?: readonly string[]
}

/**
 * 可搜尋的單選 Combobox（Popover + 輸入搜尋 + 選項列表）。
 * allowCustom 時可把搜尋字串直接當成自訂值，適合學校清單這類可擴充的長清單。
 */
export function Combobox({
  id,
  value,
  onValueChange,
  options,
  placeholder = "請選擇",
  searchPlaceholder = "搜尋…",
  emptyLabel = "找不到符合的選項",
  allowCustom = false,
  customLabel = "使用自訂值",
  disabled = false,
  className,
  contentClassName,
  "aria-label": ariaLabel,
}: {
  id?: string
  value: string
  onValueChange: (value: string) => void
  options: readonly ComboboxOption[]
  placeholder?: string
  searchPlaceholder?: string
  emptyLabel?: string
  allowCustom?: boolean
  customLabel?: string
  disabled?: boolean
  className?: string
  contentClassName?: string
  "aria-label"?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const searchRef = React.useRef<HTMLInputElement>(null)

  const filtered = React.useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return options
    return options.filter((option) => {
      const label = (option.label ?? option.value).toLowerCase()
      return (
        label.includes(keyword) ||
        option.value.toLowerCase().includes(keyword) ||
        (option.keywords ?? []).some((item) => item.toLowerCase().includes(keyword))
      )
    })
  }, [options, query])

  const trimmed = query.trim()
  const showCustom =
    allowCustom &&
    trimmed.length > 0 &&
    !options.some((option) => option.value === trimmed || (option.label ?? option.value) === trimmed)

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) setQuery("")
  }

  function select(next: string) {
    onValueChange(next)
    handleOpenChange(false)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            "h-9 w-full justify-between gap-2 px-3 text-left font-normal",
            !value && "text-muted-foreground",
            className,
          )}
        >
          <span className="truncate">{value || placeholder}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className={cn("w-(--radix-popover-trigger-width) min-w-[17rem] gap-0 p-2", contentClassName)}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          searchRef.current?.focus()
        }}
      >
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                const first = filtered[0]
                if (first) select(first.value)
                else if (showCustom) select(trimmed)
              }
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-8 pl-8"
          />
        </div>
        <div
          role="listbox"
          aria-label={ariaLabel ?? placeholder}
          className="mt-2 max-h-64 overflow-y-auto overscroll-contain rounded-md p-0.5 [scrollbar-gutter:stable]"
        >
          {filtered.map((option) => {
            const label = option.label ?? option.value
            const selected = value === option.value
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => select(option.value)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none",
                  selected ? "bg-muted/70 font-medium text-foreground" : "text-foreground/85",
                )}
              >
                <Check className={cn("size-3.5 shrink-0", selected ? "opacity-100" : "opacity-0")} />
                <span className="min-w-0 flex-1 truncate">{label}</span>
              </button>
            )
          })}
          {showCustom ? (
            <button
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => select(trimmed)}
              className="mt-0.5 flex w-full items-center gap-2 rounded-md border-t px-2 py-1.5 text-left text-body text-foreground/85 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
            >
              <Plus className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                {customLabel}「{trimmed}」
              </span>
            </button>
          ) : null}
          {filtered.length === 0 && !showCustom ? (
            <p className="px-2 py-4 text-center text-caption text-muted-foreground">{emptyLabel}</p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}
