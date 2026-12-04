import { useState, useEffect } from "react"
import {
  Bolt,
  CheckSquareIcon,
  TrophyIcon,
  RefreshCwIcon,
  AlertCircleIcon,
} from "lucide-react"
import { useAuth } from "@/modules/auth"
import { api } from "@/lib/api"
import { PageBreadcrumb } from "@/components/common/PageBreadcrumb"
import type { LeaderboardMetric, LeaderboardEntry, MyRank } from "../types"
import {
  LeaderboardHeader,
  LeaderboardFilters,
  ROLE_OPTIONS,
} from "./LeaderboardHeader"
import type {
  RoleCheckboxKey,
  SeasonPeriodOption,
  SeasonSummary,
} from "./LeaderboardHeader"
import { LeaderboardPodium } from "./LeaderboardPodium"
import { LeaderboardList } from "./LeaderboardList"
import { CommunityGoalWidget } from "./CommunityGoalWidget"

const LEADERBOARD_LIMIT = 50
const MAX_DISPLAY_RANK = 10
const DEFAULT_GOAL = {
  current: 0,
  target: 500,
  label: "Community Attendance Target",
}
const METRIC_OPTIONS = [
  { value: "points", label: "Karma Points", Icon: Bolt },
  { value: "attendance", label: "Check-ins", Icon: CheckSquareIcon },
] as const

type LeaderboardData = {
  entries?: LeaderboardEntry[]
  my_rank?: MyRank | null
  season?: SeasonSummary
  available_periods?: SeasonPeriodOption[]
  archived_periods?: SeasonPeriodOption[]
  active_period?: SeasonPeriodOption | null
  community_goal?: typeof DEFAULT_GOAL
}

export function LeaderboardPage() {
  const { authState } = useAuth()
  const myId =
    authState.status === "authenticated" ? (authState.userId ?? "") : ""
  const userRole =
    authState.status === "authenticated" ? authState.role : "member"
  const roleOptions =
    userRole === "admin" ||
    userRole === "organizer" ||
    (userRole as string) === "pengurus"
      ? ROLE_OPTIONS
      : userRole === "activist" || (userRole as string) === "aktivis"
        ? ROLE_OPTIONS.slice(0, 2)
        : ROLE_OPTIONS.slice(0, 1)

  const [metric, setMetric] = useState<LeaderboardMetric>("points")
  const [filters, setFilters] = useState<{
    period: string
    roles: RoleCheckboxKey[] | null
  }>({
    period: "default",
    roles: null,
  })
  const selectedRoles = roleOptions.filter(({ id }) =>
    filters.roles?.includes(id)
  )
  const activeRoleOptions = selectedRoles.length ? selectedRoles : roleOptions
  const activeRoles = activeRoleOptions.map(({ id }) => id)
  const roleScope = activeRoles.join(",")
  const roleGroupLabel =
    activeRoles.length === 3
      ? "All Members"
      : activeRoleOptions.map(({ label }) => label).join(" & ")

  const [data, setData] = useState<LeaderboardData>({})
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    if (authState.status !== "authenticated") {
      setIsLoading(authState.status === "loading")
      setLoadError(false)
      return
    }
    const controller = new AbortController()
    setIsLoading(true)
    setLoadError(false)
    const params = new URLSearchParams({
      metric,
      roles: roleScope,
      limit: String(LEADERBOARD_LIMIT),
    })
    if (filters.period !== "default") params.set("period", filters.period)

    api
      .get<LeaderboardData>(`/leaderboard?${params}`, {
        noCache: true,
        signal: controller.signal,
      })
      .then((response) => {
        if (!controller.signal.aborted) setData(response)
      })
      .catch((err: unknown) => {
        if (
          !controller.signal.aborted &&
          !(err instanceof Error && err.name === "AbortError")
        ) {
          setLoadError(true)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false)
      })
    return () => controller.abort()
  }, [metric, filters.period, reloadToken, roleScope, authState.status, myId])

  const entries = (data.entries ?? [])
    .filter(
      (entry) =>
        entry.value > 0 && entry.rank > 0 && entry.rank <= MAX_DISPLAY_RANK
    )
    .slice(0, LEADERBOARD_LIMIT)
  const podium = entries.filter(({ rank }) => rank <= 3)
  const rest = entries.filter(({ rank }) => rank > 3)
  const metricUnit = metric === "points" ? "points" : "check-ins"
  const myRank = data.my_rank
  const outsideTop10Entry: LeaderboardEntry | null =
    myId &&
    myRank?.is_in_top === false &&
    !entries.some(({ user_id }) => user_id === myId)
      ? {
          user_id: myId,
          username: myRank.username || authState.username || undefined,
          name: myRank.name || authState.name || "You",
          initials: myRank.initials || "YO",
          value: myRank.value,
          rank: myRank.rank,
          label: `${myRank.value} ${metricUnit}`,
          role: myRank.role || userRole || "member",
        }
      : null
  const communityGoal = data.community_goal ?? DEFAULT_GOAL

  return (
    <main className="relative min-h-screen bg-canvas text-left font-sans antialiased">
      <PageBreadcrumb
        items={[{ label: "Leaderboard" }]}
        actions={
          <LeaderboardFilters
            availablePeriods={data.available_periods ?? []}
            archivedPeriods={data.archived_periods ?? []}
            periodKey={filters.period}
            roles={activeRoles}
            roleOptions={roleOptions}
            onApply={(period, roles) => setFilters({ period, roles })}
          />
        }
      />

      <div className="px-3.5 py-4 pb-32 sm:px-6 sm:py-6 md:px-8 md:pb-12 lg:px-12">
        <div className="mx-auto max-w-7xl space-y-4">
          <LeaderboardHeader
            seasonData={data.season ?? null}
            activePeriod={data.active_period ?? null}
            roleGroupLabel={roleGroupLabel}
            communityGoal={communityGoal}
          />

          <div
            role="tablist"
            aria-label="Leaderboard metric"
            className="inline-flex w-full items-center gap-1 rounded-full border border-black/[0.06] bg-[#faf5e8]/85 p-1 shadow-2xs ring-1 ring-white/60 backdrop-blur-xl sm:w-auto"
          >
            {METRIC_OPTIONS.map(({ value, label, Icon }) => {
              const isSelected = metric === value
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setMetric(value)}
                  className={
                    "inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap transition-all outline-none select-none sm:px-4 sm:text-base " +
                    (isSelected
                      ? "bg-[#0a0a0a] text-white shadow-xs"
                      : "text-[#6a6a6a] hover:bg-[#fffaf0]/60 hover:text-[#0a0a0a]")
                  }
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              )
            })}
          </div>

          {/* ── Responsive Two-Column Layout (Top 10 + Bottom Self Rank) ── */}
          <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-12 lg:gap-6">
            <div className="space-y-4 md:col-span-8">
              <div className="space-y-4 sm:rounded-xl sm:border sm:border-hairline sm:bg-surface-soft/50 sm:p-5">
                {isLoading ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="space-y-3 py-2"
                  >
                    <span className="sr-only">Loading leaderboard…</span>
                    <div className="flex items-end justify-center gap-3 rounded-lg bg-surface-soft p-5 sm:gap-5">
                      <div className="h-20 w-20 animate-pulse rounded-md bg-surface-strong" />
                      <div className="h-28 w-24 animate-pulse rounded-md bg-clay-ochre/40" />
                      <div className="h-16 w-20 animate-pulse rounded-md bg-surface-strong" />
                    </div>
                    {Array.from({ length: 4 }).map((_, index) => (
                      <div
                        key={index}
                        className="flex min-h-[60px] items-center gap-3 rounded-lg border border-hairline bg-surface-soft/70 p-3"
                      >
                        <div className="size-6 animate-pulse rounded bg-surface-strong" />
                        <div className="size-10 animate-pulse rounded-sm bg-surface-strong" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3 w-2/5 animate-pulse rounded bg-surface-strong" />
                          <div className="h-2.5 w-1/4 animate-pulse rounded bg-surface-strong" />
                        </div>
                        <div className="h-4 w-12 animate-pulse rounded bg-surface-strong" />
                      </div>
                    ))}
                  </div>
                ) : loadError ? (
                  <div
                    role="alert"
                    className="flex flex-col items-center justify-center gap-4 rounded-xl border border-hairline bg-surface-soft px-4 py-14 text-center"
                  >
                    <div className="flex size-12 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                      <AlertCircleIcon className="size-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-ink">
                        Unable to load leaderboard
                      </h3>
                      <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-text-muted">
                        Leaderboard could not be loaded. Please check your
                        connection and try again.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReloadToken((token) => token + 1)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-ink px-5 py-2.5 text-base font-semibold text-white transition-colors hover:bg-clay-primary-active focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:outline-none"
                    >
                      <RefreshCwIcon className="size-4" aria-hidden="true" />
                      Try again
                    </button>
                  </div>
                ) : entries.length === 0 ? (
                  <div className="space-y-3 rounded-xl border border-dashed border-hairline bg-canvas px-4 py-12 text-center">
                    <div className="mx-auto flex size-12 items-center justify-center rounded-md border border-hairline bg-surface-soft text-clay-ochre">
                      <TrophyIcon className="size-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-ink">
                        No Ranking Data Found
                      </h3>
                      <p className="mx-auto mt-1 max-w-sm text-sm text-text-muted">
                        No members found in <strong>{roleGroupLabel}</strong>{" "}
                        category for this season.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <LeaderboardPodium
                      podium={podium}
                      myId={myId}
                      metricUnit={metricUnit}
                    />

                    <LeaderboardList
                      rest={rest}
                      allEntries={entries}
                      outsideTop10Entry={outsideTop10Entry}
                      myId={myId}
                      metricUnit={metricUnit}
                    />
                  </>
                )}
              </div>
            </div>

            <CommunityGoalWidget
              current={communityGoal.current}
              target={communityGoal.target}
              label={communityGoal.label}
              seasonTargetOverride={data.season?.target_attendance}
            />
          </div>
        </div>
      </div>
    </main>
  )
}
