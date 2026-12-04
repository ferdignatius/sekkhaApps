import { useState } from "react"
import {
  ArchiveIcon,
  CheckIcon,
  ChevronDownIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  TimerIcon,
  TrophyIcon,
} from "lucide-react"
import { Button } from "@/components/base/Button"
import { Input } from "@/components/base/Input"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/base/Dialog"
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/base/Drawer"
import { useIsDesktop } from "@/hooks/useIsDesktop"
import type { LeaderboardPeriod } from "../types"

export type SeasonPeriodOption = LeaderboardPeriod

export interface SeasonSummary {
  id?: string
  name: string
  code?: string | null
  start_date: string
  end_date: string
  days_left: number
  target_attendance: number
  description?: string | null
}

export interface CommunityGoalSummary {
  current: number
  target: number
  label: string
}

const dateFormatter = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Jakarta",
  month: "short",
  day: "numeric",
  year: "numeric",
})

function formatShortRange(start?: string, end?: string) {
  return start && end
    ? dateFormatter.formatRange(new Date(start), new Date(end))
    : null
}

export function LeaderboardHeader({
  seasonData,
  activePeriod,
  roleGroupLabel,
  communityGoal,
}: {
  seasonData: SeasonSummary | null
  activePeriod: SeasonPeriodOption | null
  roleGroupLabel: string
  communityGoal?: CommunityGoalSummary
}) {
  const period = activePeriod ?? seasonData
  const dateRange = formatShortRange(period?.start_date, period?.end_date)
  const effectiveTarget = communityGoal?.target || 500
  const currentCheckins = communityGoal?.current || 0
  const goalPct = Math.min(
    100,
    Math.round((currentCheckins / effectiveTarget) * 100)
  )

  return (
    <header className="rounded-2xl bg-ink p-4 text-white shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-clay-ochre text-ink">
            <TrophyIcon className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl truncate font-bold tracking-tight sm:text-3xl">
              {period?.name ?? "Leaderboard"}
            </h1>
            <p className="mt-0.5 truncate text-sm text-white/75">
              {[roleGroupLabel, dateRange].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>

        {activePeriod?.is_archived ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-clay-ochre">
            <ArchiveIcon className="size-3" aria-hidden="true" />
            Archived
          </span>
        ) : (
          period && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-white/90">
              <TimerIcon
                className="size-3 text-clay-ochre"
                aria-hidden="true"
              />
              {period.days_left}d left
            </span>
          )
        )}
      </div>

      {activePeriod?.is_archived && (
        <p className="mt-2 text-xs font-medium text-clay-ochre/90">
          Archived Season · Final Standings
        </p>
      )}

      {communityGoal && (
        <div className="mt-3.5 border-t border-white/10 pt-3 md:hidden">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate text-white/80">
              <strong className="font-semibold text-white">
                Community goal
              </strong>{" "}
              ·{" "}
              <span className="tabular-nums">
                {currentCheckins} / {effectiveTarget} check-ins
              </span>
            </span>
            <span className="shrink-0 font-bold tabular-nums text-clay-ochre">
              {goalPct}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Community attendance progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={goalPct}
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15"
          >
            <div
              className="h-full rounded-full bg-clay-ochre transition-all duration-500"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>
      )}
    </header>
  )
}

export const ROLE_OPTIONS = [
  { id: "umat", label: "Members" },
  { id: "aktivis", label: "Activists" },
  { id: "pengurus", label: "Organizers" },
] as const

type RoleOption = (typeof ROLE_OPTIONS)[number]
export type RoleCheckboxKey = RoleOption["id"]

export function LeaderboardFilters({
  availablePeriods,
  archivedPeriods,
  periodKey,
  roles,
  roleOptions,
  onApply,
}: {
  availablePeriods: SeasonPeriodOption[]
  archivedPeriods: SeasonPeriodOption[]
  periodKey: string
  roles: RoleCheckboxKey[]
  roleOptions: readonly RoleOption[]
  onApply: (period: string, roles: RoleCheckboxKey[]) => void
}) {
  const isDesktop = useIsDesktop(640)
  const [open, setOpen] = useState(false)
  const [draftPeriod, setDraftPeriod] = useState(periodKey)
  const [draftRoles, setDraftRoles] = useState(roles)
  const [search, setSearch] = useState("")
  const [archivesExpanded, setArchivesExpanded] = useState(true)

  const allowedDraftRoles = roleOptions
    .filter(({ id }) => draftRoles.includes(id))
    .map(({ id }) => id)
  const searchTerm = search.trim().toLowerCase()
  const archives = archivedPeriods.filter((period) =>
    `${period.name} ${period.code ?? ""} ${new Date(period.end_date).getUTCFullYear()}`
      .toLowerCase()
      .includes(searchTerm)
  )
  const defaultPeriodKey = availablePeriods[0]?.key
  const effectivePeriod =
    draftPeriod === "default" ? defaultPeriodKey : draftPeriod
  const hasActiveFilters =
    periodKey !== "default" || roles.length < roleOptions.length

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraftPeriod(periodKey)
      setDraftRoles(roles)
      setSearch("")
      setArchivesExpanded(archivedPeriods.length <= 5 || archivedPeriods.some((p) => p.id === periodKey))
    }
    setOpen(nextOpen)
  }

  function handleReset() {
    setDraftPeriod("default")
    setDraftRoles(roleOptions.map(({ id }) => id))
    setSearch("")
  }

  function renderPeriod(period: SeasonPeriodOption, key: string) {
    const selected = effectivePeriod === key
    return (
      <label
        key={period.id}
        className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-[14px] border px-3.5 py-2.5 text-sm transition-colors ${
          selected
            ? "border-ink bg-[#faf5e8]"
            : "border-hairline bg-[#fffaf0] hover:bg-[#faf5e8]/60"
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <input
            type="radio"
            name="leaderboard-period"
            className="size-4 shrink-0 accent-ink"
            checked={selected}
            onChange={() => setDraftPeriod(key)}
          />
          <span className="min-w-0">
            <span className="block truncate text-base font-semibold text-ink">
              {period.name}
            </span>
            <span className="block text-sm text-text-muted">
              {formatShortRange(period.start_date, period.end_date)}
            </span>
          </span>
        </div>
        {selected && (
          <CheckIcon
            className="size-4 shrink-0 text-ink"
            aria-hidden="true"
          />
        )}
      </label>
    )
  }

  const triggerButton = (
    <Button
      variant="outline"
      size="sm"
      aria-label="Filter"
      className="relative h-9 gap-1.5 rounded-full border-[#e5dec9] bg-[#fffaf0] px-3.5 text-sm font-semibold text-[#0a0a0a] hover:bg-[#faf5e8]"
      disabled={
        !availablePeriods.length &&
        !archivedPeriods.length &&
        roleOptions.length < 2
      }
    >
      <SlidersHorizontalIcon className="size-3.5" aria-hidden="true" />
      <span>Filter</span>
      {hasActiveFilters && (
        <span
          className="size-1.5 rounded-full bg-clay-ochre"
          aria-hidden="true"
        />
      )}
    </Button>
  )

  const filterBody = (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5">
      {roleOptions.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Groups
          </legend>
          <div className="flex flex-wrap gap-2">
            {roleOptions.map(({ id, label }) => {
              const checked = allowedDraftRoles.includes(id)
              const onlyOneLeft = checked && allowedDraftRoles.length === 1
              return (
                <label
                  key={id}
                  className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors select-none ${
                    checked
                      ? "border-ink bg-ink text-white"
                      : "border-[#e5dec9] bg-[#fffaf0] text-ink hover:bg-[#faf5e8]"
                  } ${onlyOneLeft ? "opacity-90" : ""}`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    disabled={onlyOneLeft}
                    onChange={() =>
                      setDraftRoles((current) =>
                        checked
                          ? current.filter((role) => role !== id)
                          : [...current, id]
                      )
                    }
                  />
                  {checked && (
                    <CheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{label}</span>
                </label>
              )
            })}
          </div>
        </fieldset>
      )}

      {availablePeriods.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Active periods
          </legend>
          <div className="space-y-2">
            {availablePeriods.map((period) => renderPeriod(period, period.key))}
          </div>
        </fieldset>
      )}

      {archivedPeriods.length > 0 && (
        <fieldset className="space-y-2.5">
          <button
            type="button"
            onClick={() => setArchivesExpanded((prev) => !prev)}
            aria-expanded={archivesExpanded}
            className="flex w-full cursor-pointer items-center justify-between text-left"
          >
            <legend className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Archived periods ({archivedPeriods.length})
            </legend>
            <ChevronDownIcon
              className={`size-4 text-text-muted transition-transform ${
                archivesExpanded ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          {archivesExpanded && (
            <div className="space-y-2.5">
              <Input
                type="search"
                aria-label="Search past seasons"
                placeholder="Search past seasons"
                className="rounded-full border-[#e5dec9] bg-[#fffaf0]"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                startIcon={
                  <SearchIcon
                    className="size-4 text-[#6a6a6a]"
                    aria-hidden="true"
                  />
                }
              />
              {archives.length > 0 ? (
                <div className="max-h-48 space-y-2 overflow-y-auto pr-0.5">
                  {archives.map((period) => renderPeriod(period, period.id))}
                </div>
              ) : (
                <p className="py-2 text-sm text-text-muted">
                  No archived periods match your search.
                </p>
              )}
            </div>
          )}
        </fieldset>
      )}
    </div>
  )

  const footerActions = (
    <div className="flex w-full items-center justify-between gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleReset}
        className="text-sm font-semibold text-text-muted hover:text-ink"
      >
        Reset
      </Button>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpen(false)}
          className="h-10 rounded-full border-[#e5dec9] bg-[#fffaf0] px-4 text-sm font-semibold text-ink"
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!allowedDraftRoles.length}
          onClick={() => {
            onApply(draftPeriod, allowedDraftRoles)
            setOpen(false)
          }}
          className="h-10 rounded-full bg-ink px-5 text-base font-semibold text-white hover:bg-[#262626]"
        >
          Apply
        </Button>
      </div>
    </div>
  )

  if (!isDesktop) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerTrigger asChild>{triggerButton}</DrawerTrigger>
        <DrawerContent className="flex max-h-[85dvh] flex-col bg-canvas">
          <DrawerHeader className="border-b border-hairline px-4 pt-2 pb-3 text-left">
            <DrawerTitle className="text-lg font-bold text-ink">
              Filter leaderboard
            </DrawerTitle>
          </DrawerHeader>
          {filterBody}
          <DrawerFooter className="border-t border-hairline bg-canvas px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {footerActions}
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{triggerButton}</DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[85dvh] flex-col gap-0 bg-canvas p-0 sm:max-w-md"
      >
        <DialogHeader className="border-b border-hairline px-5 py-4">
          <DialogTitle className="text-lg font-bold text-ink">
            Filter leaderboard
          </DialogTitle>
        </DialogHeader>
        {filterBody}
        <DialogFooter className="border-t border-hairline px-5 py-3.5">
          {footerActions}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
