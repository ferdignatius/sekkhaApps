// components/ui/EventCalendar
// Custom month-grid calendar adhering strictly to Clay Design System tokens.
// English localized, consistent border radii, warm canvas palette, and interactive dot indicators.

import { useEffect, useRef, useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

export interface EventDotItem {
  colorHex?: string
  className?: string
}

export interface EventCalendarProps {
  /** Map of ISO date string ("YYYY-MM-DD") → array of dot bg-color classes or hex items (max 3 shown) */
  dots?: Record<string, (string | EventDotItem)[]>
  /** Selected day as "YYYY-MM-DD", or null for no selection */
  selected?: string | null
  onSelect?: (date: string | null) => void
  /** The month to display (only year/month matter) */
  month: Date
  onMonthChange?: (month: Date) => void
  /** Render compact layout for form pickers */
  compact?: boolean
  /** Whether to hide the built-in month navigation header */
  hideHeader?: boolean
  /** Whether to hide the built-in Today reset button in the header */
  hideTodayButton?: boolean
  /** Whether clicking the already-selected day deselects it (default true) */
  allowDeselect?: boolean
  /** Visually dim and disable dates strictly before today (default false) */
  disablePastDates?: boolean
}

const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

function toKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function buildGrid(year: number, month: number): Date[][] {
  const firstDay = new Date(year, month, 1)
  const startOffset = firstDay.getDay()
  const grid: Date[][] = []
  const current = new Date(year, month, 1 - startOffset)
  for (let row = 0; row < 6; row++) {
    const week: Date[] = []
    for (let col = 0; col < 7; col++) {
      week.push(new Date(current))
      current.setDate(current.getDate() + 1)
    }
    grid.push(week)
  }
  return grid
}

function monthLabel(date: Date): string {
  return `${MONTHS_EN[date.getMonth()]} ${date.getFullYear()}`
}

export function EventCalendar({
  dots = {},
  selected,
  onSelect,
  month,
  onMonthChange,
  compact = false,
  hideHeader = false,
  hideTodayButton = false,
  allowDeselect = true,
  disablePastDates = false,
}: EventCalendarProps) {
  const today = new Date()
  const todayKey = toKey(today)
  const year = month.getFullYear()
  const mo = month.getMonth()

  const prevDate = new Date(year, mo - 1, 1)
  const nextDate = new Date(year, mo + 1, 1)

  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)
  const didSwipeRef = useRef(false)
  const slideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [dragOffset, setDragOffset] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [slideTarget, setSlideTarget] = useState<"prev" | "next" | null>(null)
  const [enableTransition, setEnableTransition] = useState(false)

  useEffect(() => {
    return () => {
      if (slideTimerRef.current) clearTimeout(slideTimerRef.current)
    }
  }, [])

  function triggerMonthSlide(direction: "prev" | "next") {
    const targetMonth = direction === "prev" ? prevDate : nextDate
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches

    if (prefersReducedMotion) {
      onMonthChange?.(targetMonth)
      return
    }

    if (slideTimerRef.current) clearTimeout(slideTimerRef.current)
    setEnableTransition(true)
    setDragOffset(0)
    setSlideTarget(direction)
    slideTimerRef.current = setTimeout(() => {
      setEnableTransition(false)
      setSlideTarget(null)
      onMonthChange?.(targetMonth)
    }, 210)
  }

  function prevMonth() {
    triggerMonthSlide("prev")
  }
  function nextMonth() {
    triggerMonthSlide("next")
  }
  function resetToToday() {
    setEnableTransition(false)
    setSlideTarget(null)
    setDragOffset(0)
    onMonthChange?.(new Date())
    onSelect?.(toKey(today))
  }

  function handleDayClick(date: Date) {
    if (didSwipeRef.current) {
      didSwipeRef.current = false
      return
    }
    const key = toKey(date)
    if (disablePastDates && key < todayKey) return
    if (selected === key) {
      if (allowDeselect) {
        onSelect?.(null)
      }
    } else {
      onSelect?.(key)
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (slideTarget) return
    if (e.button !== 0 && e.pointerType === "mouse") return
    pointerStartRef.current = { x: e.clientX, y: e.clientY }
    didSwipeRef.current = false
    setIsDragging(false)
    setEnableTransition(false)
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const start = pointerStartRef.current
    if (!start || slideTarget) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      didSwipeRef.current = true
      setIsDragging(true)
      setDragOffset(Math.max(-220, Math.min(220, dx)))
    }
  }

  function handlePointerEnd(
    e: React.PointerEvent<HTMLDivElement>,
    commit: boolean
  ) {
    const start = pointerStartRef.current
    pointerStartRef.current = null
    setIsDragging(false)
    if (!start || !commit || slideTarget) {
      setEnableTransition(true)
      setDragOffset(0)
      return
    }
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy)) {
      didSwipeRef.current = true
      triggerMonthSlide(dx < 0 ? "next" : "prev")
      setTimeout(() => {
        didSwipeRef.current = false
      }, 0)
    } else {
      setEnableTransition(true)
      setDragOffset(0)
      didSwipeRef.current = false
    }
  }

  function renderMonthGrid(
    targetYear: number,
    targetMo: number,
    isInteractive: boolean
  ) {
    const targetGrid = buildGrid(targetYear, targetMo)
    return (
      <div
        aria-hidden={!isInteractive || undefined}
        className="grid w-1/3 shrink-0 grid-cols-7 gap-1"
      >
        {targetGrid.flat().map((date, i) => {
          const key = toKey(date)
          const isCurrentMonth = date.getMonth() === targetMo
          const isToday = isSameDay(date, today)
          const isSelected = isInteractive && selected === key
          const isPast = disablePastDates && key < todayKey
          const dayDots = (dots[key] ?? []).slice(0, 3)

          return (
            <button
              key={i}
              type="button"
              tabIndex={isInteractive ? undefined : -1}
              disabled={!isInteractive || isPast}
              title={
                isInteractive && isPast
                  ? "Past dates cannot be selected for new events"
                  : undefined
              }
              onClick={isInteractive ? () => handleDayClick(date) : undefined}
              aria-label={
                isInteractive
                  ? date.toLocaleDateString("en-US", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })
                  : undefined
              }
              aria-pressed={isInteractive ? isSelected : undefined}
              className={[
                "relative mx-auto flex flex-col items-center justify-center transition-all",
                compact
                  ? "h-7 w-7 rounded-[8px] text-xs font-semibold"
                  : "h-9 w-9 rounded-[10px] text-xs font-semibold sm:h-9.5 sm:w-9.5",
                isPast
                  ? "cursor-not-allowed text-[#6a6a6a]/30 line-through"
                  : isSelected
                    ? "scale-105 cursor-pointer bg-[#0a0a0a] font-bold text-white shadow-xs"
                    : isToday
                      ? "cursor-pointer border-2 border-[#0a0a0a] bg-[#faf5e8] font-bold text-[#0a0a0a] shadow-2xs"
                      : isCurrentMonth
                        ? "cursor-pointer text-[#0a0a0a] hover:scale-105 hover:bg-[#faf5e8]"
                        : "cursor-pointer font-normal text-[#6a6a6a]/40 hover:bg-[#faf5e8]/50",
              ].join(" ")}
            >
              {/* Day number */}
              <span className="leading-none">{date.getDate()}</span>

              {/* Event dots indicator */}
              {dayDots.length > 0 && (
                <span
                  className="mt-1 flex items-center gap-[3px]"
                  aria-hidden="true"
                >
                  {dayDots.map((dot, di) => {
                    const isObj = typeof dot === "object" && dot !== null
                    const hex = isObj
                      ? (dot as EventDotItem).colorHex
                      : undefined
                    const cls = isObj
                      ? (dot as EventDotItem).className
                      : typeof dot === "string"
                        ? dot
                        : undefined

                    return (
                      <span
                        key={di}
                        className={[
                          "h-1.5 w-1.5 rounded-full shadow-2xs",
                          isSelected ? "bg-white" : (cls ?? ""),
                        ].join(" ")}
                        style={
                          !isSelected && hex
                            ? { backgroundColor: hex }
                            : undefined
                        }
                      />
                    )
                  })}
                </span>
              )}
            </button>
          )
        })}
      </div>
    )
  }

  const baseTranslate =
    slideTarget === "prev"
      ? "0%"
      : slideTarget === "next"
        ? "-66.666667%"
        : "-33.333333%"

  return (
    <div
      className={`w-full overflow-hidden text-left font-sans select-none ${
        compact
          ? "space-y-2 bg-transparent p-1.5"
          : "space-y-3 rounded-[20px] border border-[#e5e5e5] bg-[#fffaf0] p-4 shadow-xs"
      }`}
    >
      {/* ── Month Navigation Header ── */}
      {!hideHeader && (
        <div className="flex items-center justify-between border-b border-[#e5e5e5] px-0.5 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold tracking-tight text-[#0a0a0a]">
              {monthLabel(month)}
            </span>
            {!hideTodayButton && (
              <button
                type="button"
                onClick={resetToToday}
                className="cursor-pointer rounded-[8px] border border-[#e5e5e5] bg-[#faf5e8] px-2 py-0.5 text-xs font-semibold text-[#0a0a0a] transition-colors hover:bg-[#f5f0e0]"
                title="Reset to current month"
              >
                Today
              </button>
            )}
          </div>

          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              title="Previous month"
              className="flex size-7 cursor-pointer items-center justify-center rounded-[8px] border border-[#e5e5e5] bg-[#faf5e8] text-[#0a0a0a] transition-colors hover:bg-[#f5f0e0]"
            >
              <ChevronLeftIcon className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              title="Next month"
              className="flex size-7 cursor-pointer items-center justify-center rounded-[8px] border border-[#e5e5e5] bg-[#faf5e8] text-[#0a0a0a] transition-colors hover:bg-[#f5f0e0]"
            >
              <ChevronRightIcon className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* ── Day-of-week headers ── */}
      <div className="grid grid-cols-7 text-center">
        {DAYS_EN.map((d) => (
          <div
            key={d}
            className="py-1 text-[11px] font-bold tracking-tight text-[#6a6a6a] uppercase"
          >
            {d}
          </div>
        ))}
      </div>

      {/* ── 3-Panel iOS-style Swipeable Day Grid (Prev | Current | Next) ── */}
      <div
        className="overflow-hidden"
        style={{ touchAction: "pan-y" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => handlePointerEnd(e, true)}
        onPointerCancel={(e) => handlePointerEnd(e, false)}
      >
        <div
          style={{
            transform:
              dragOffset !== 0
                ? `translateX(calc(${baseTranslate} + ${dragOffset}px))`
                : `translateX(${baseTranslate})`,
          }}
          className={`flex w-[300%] ${
            !isDragging && enableTransition
              ? "transition-transform duration-200 ease-out"
              : ""
          }`}
        >
          {renderMonthGrid(prevDate.getFullYear(), prevDate.getMonth(), false)}
          {renderMonthGrid(year, mo, true)}
          {renderMonthGrid(nextDate.getFullYear(), nextDate.getMonth(), false)}
        </div>
      </div>
    </div>
  )
}
