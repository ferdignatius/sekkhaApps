import { activeSeasonPeriods, type LeaderboardPeriod } from "../../lib/seasonPeriods"
import { leaderboardModels } from "./models"
import { redis } from "../../lib/redis"
import { CacheKeys } from "../../lib/cache"
import { AppError } from "../../lib/AppError"

export interface LeaderboardUserEntry {
  user_id: string
  username: string
  name: string
  initials: string
  rank: number
  group_size?: number
  value: number
  attendances_count: number
  avatar_url?: string | null
  role: string
}

export interface SeasonInfo {
  id?: string
  name: string
  code?: string | null
  start_date: string
  end_date: string
  days_left: number
  target_attendance: number
  description?: string | null
}

export type { LeaderboardPeriod } from "../../lib/seasonPeriods"

export interface LeaderboardSnapshot {
  entries: LeaderboardUserEntry[]
  community_total: number
  season: SeasonInfo
  available_periods: LeaderboardPeriod[]
  archived_periods?: LeaderboardPeriod[]
  active_period: LeaderboardPeriod
  calculated_at: string
}

const METRICS = ["points", "attendance"] as const
export type MetricType = (typeof METRICS)[number]

const usernameOrder = new Intl.Collator("en", { sensitivity: "base" })

function rankLeaderboardEntries(entries: LeaderboardUserEntry[]) {
  const sorted = [...entries].sort((a, b) =>
    b.value - a.value ||
    usernameOrder.compare(a.username.replace(/^@/, ""), b.username.replace(/^@/, "")) ||
    a.user_id.localeCompare(b.user_id)
  )
  const groupSizes = new Map<number, number>()
  for (const { value } of sorted) {
    if (value > 0) groupSizes.set(value, (groupSizes.get(value) ?? 0) + 1)
  }
  let rank = 0
  let prevValue: number | null = null
  return sorted.map((entry) => {
    if (entry.value <= 0) {
      return { ...entry, rank: 0, group_size: 0 }
    }
    if (prevValue === null || entry.value !== prevValue) rank++
    prevValue = entry.value
    return { ...entry, rank, group_size: groupSizes.get(entry.value)! }
  })
}

function leaderboardCacheKey(metric: MetricType, periodKey: string, identifier: string) {
  return CacheKeys.leaderboard(metric, `${periodKey}:${identifier}`)
}

/**
 * Resolves standard calendar periods and active custom seasons.
 * Dynamic tab priority:
 * 1. If active custom season exists: [ Custom, Semester, Annual ]
 * 2. If no active custom season: [ Semester, Annual ]
 */
export async function resolveLeaderboardPeriods(now = new Date()): Promise<{
  periods: LeaderboardPeriod[]
  archivedPeriods: LeaderboardPeriod[]
  activeCustom: any | null
}> {
  const configured = await leaderboardModels.findActiveSeason()
  const { periods, activeCustom } = activeSeasonPeriods(now, configured)
  if (configured?.isActive && configured.endDate < now) {
    void leaderboardModels.deactivateAllSeasons().catch(() => {})
  }

  // Resolve past / archived seasons from DB so users can inspect historical standings
  const rawPastSeasons = await (leaderboardModels.findPastSeasons?.(now).catch(() => []) ?? Promise.resolve([]))
  const activePeriodCodes = new Set(periods.map((p) => p.code).filter(Boolean) as string[])
  const archivedPeriods: LeaderboardPeriod[] = rawPastSeasons
    .filter((s) => {
      if (s.id === activeCustom?.id) return false
      if (s.endDate >= now && s.code && activePeriodCodes.has(s.code)) return false
      return true
    })
    .map((s) => {
      const periodKey: "custom" | "semester" | "annual" = s.code?.includes("-SEM")
        ? "semester"
        : s.code?.includes("-ANNUAL")
          ? "annual"
          : "custom"
      return {
        id: s.id,
        key: periodKey,
        name: s.name,
        code: s.code,
        start_date: s.startDate.toISOString(),
        end_date: s.endDate.toISOString(),
        days_left: 0,
        target_attendance: s.targetAttendance,
        is_active: false,
        is_custom: periodKey === "custom",
        is_archived: true,
        description: s.description,
      }
    })

  return { periods, archivedPeriods, activeCustom }
}

export async function resolveActiveSeason(now = new Date()) {
  const activeSeason = await leaderboardModels.findActiveSeason()
  if (activeSeason) {
    if (activeSeason.endDate >= now) {
      await leaderboardModels.deactivateOtherSeasons(activeSeason.id)
      return activeSeason
    }
    await leaderboardModels.deactivateAllSeasons()
  }

  const scheduledSeason = await leaderboardModels.findScheduledSeason(now)
  if (scheduledSeason) {
    await leaderboardModels.deactivateAllSeasons()
    return leaderboardModels.activateSeason(scheduledSeason.id)
  }

  const year = now.getFullYear()
  const q = Math.floor(now.getMonth() / 3) + 1
  return leaderboardModels.createSeason({
    name: `Season ${q} · ${year}`,
    code: `S${year}-Q${q}`,
    startDate: new Date(year, (q - 1) * 3, 1),
    endDate: new Date(year, q * 3, 0, 23, 59, 59),
    isActive: true,
    targetAttendance: 500,
    description: `Season kuartal ${q} tahun ${year}`,
  })
}

const activeComputations = new Map<string, Promise<void>>()

const LEADERBOARD_CACHE_TTL_SECONDS = 60
const LEADERBOARD_CACHE_TTL_MS = LEADERBOARD_CACHE_TTL_SECONDS * 1000

interface MemoryLeaderboardEntry {
  snapshot: LeaderboardSnapshot
  expiresAt: number
}

/**
 * Per-process fallback cache bounded by LEADERBOARD_CACHE_TTL_MS when Redis is unavailable.
 */
const memoryLeaderboardCache = new Map<string, MemoryLeaderboardEntry>()

function getValidMemorySnapshot(cacheKey: string): LeaderboardSnapshot | null {
  const entry = memoryLeaderboardCache.get(cacheKey)
  if (!entry) return null
  if (Date.now() >= entry.expiresAt) {
    memoryLeaderboardCache.delete(cacheKey)
    return null
  }
  return entry.snapshot
}

export function clearMemoryLeaderboardCache(): void {
  memoryLeaderboardCache.clear()
}

export function computeAndCacheLeaderboard(periodTarget?: LeaderboardPeriod): Promise<void> {
  const periodKey = periodTarget ? `${periodTarget.key}:${periodTarget.code || periodTarget.id}` : "default"
  const existing = activeComputations.get(periodKey)
  if (existing) return existing

  const computation = computeAndCacheLeaderboardInternal(periodTarget)
  activeComputations.set(periodKey, computation)
  void computation
    .finally(() => {
      if (activeComputations.get(periodKey) === computation) {
        activeComputations.delete(periodKey)
      }
    })
    .catch(() => {
      // Preserves the error
    })
  return computation
}

/** Computes a fresh snapshot for each supported metric within the period's date bounds. */
async function computeAndCacheLeaderboardInternal(periodTarget?: LeaderboardPeriod): Promise<void> {
  try {
    const now = new Date()
    const { periods } = await resolveLeaderboardPeriods(now)
    const activePeriod = periodTarget || periods[0]

    const startDate = new Date(activePeriod.start_date)
    const endDate = new Date(activePeriod.end_date)

    // Fetch lean user rows plus grouped attendances and points strictly within date range
    const [users, attendanceCounts, totalAttendances, pointTotals] = await Promise.all([
      leaderboardModels.findLeaderboardUsers(),
      leaderboardModels.findAttendanceCountsByUser(startDate, endDate),
      leaderboardModels.countTotalAttendances(startDate, endDate),
      leaderboardModels.findPointTotalsByUser(startDate, endDate),
    ])

    const attendanceByUser = new Map(
      attendanceCounts.map((row) => [row.userId, row._count._all])
    )
    const pointsByUser = new Map(
      pointTotals.map((row) => [row.userId, row._sum.amount ?? 0])
    )

    const nowIso = now.toISOString()
    const seasonInfo: SeasonInfo = {
      id: activePeriod.id,
      name: activePeriod.name,
      code: activePeriod.code,
      start_date: activePeriod.start_date,
      end_date: activePeriod.end_date,
      days_left: activePeriod.days_left,
      target_attendance: activePeriod.target_attendance,
      description: activePeriod.description,
    }

    for (const metric of METRICS) {
      const isAllTimeFallback = (activePeriod.key as string) === "all_time"
      const list = rankLeaderboardEntries(users.map((u) => {
          const safeUsername =
            u.username ||
            u.profile?.name?.split(" ")[0]?.toLowerCase() ||
            "member"
          const safeName = u.profile?.name || safeUsername
          const initials = u.username
            ? u.username.replace(/^@/, "").slice(0, 2).toUpperCase()
            : safeName
                .split(" ")
                .slice(0, 2)
                .map((w) => (w && w[0] ? w[0].toUpperCase() : ""))
                .join("") || "AS"
          const attendanceCount =
            isAllTimeFallback && attendanceByUser.size === 0
              ? (u.stats?.totalAttendances ?? 0)
              : (attendanceByUser.get(u.id) ?? 0)
          const pointsCount =
            isAllTimeFallback && pointsByUser.size === 0
              ? (u.stats?.points ?? 0)
              : (pointsByUser.get(u.id) ?? 0)

          const val = metric === "points" ? pointsCount : attendanceCount

          return {
            user_id: u.id,
            username: safeUsername,
            name: safeName,
            initials,
            rank: 0,
            value: val,
            attendances_count: attendanceCount,
            avatar_url: null,
            role: u.role || "member",
          }
        }))

      const communityTotal =
        isAllTimeFallback && totalAttendances === 0
          ? users.reduce((acc, u) => acc + (u.stats?.totalAttendances ?? 0), 0)
          : totalAttendances

      const snapshot: LeaderboardSnapshot = {
        entries: list,
        community_total: communityTotal,
        season: seasonInfo,
        available_periods: periods,
        active_period: activePeriod,
        calculated_at: nowIso,
      }

      const cacheKey = leaderboardCacheKey(metric, activePeriod.key, activePeriod.code || activePeriod.id)
      memoryLeaderboardCache.set(cacheKey, {
        snapshot,
        expiresAt: Date.now() + LEADERBOARD_CACHE_TTL_MS,
      })
      try {
        if (redis.status === "ready") {
          await redis.set(cacheKey, JSON.stringify(snapshot), "EX", LEADERBOARD_CACHE_TTL_SECONDS)
        }
      } catch {
        // Fall back cleanly to memoryLeaderboardCache
      }
    }
  } catch (err: any) {
    console.warn("⚠️ Failed to compute leaderboard snapshot:", err?.message || err)
    throw err
  }
}

/**
 * Gets the pre-computed snapshot for a given metric and period. If missing or stale, computes immediately.
 */
function attachArchivedMetadata(
  snapshot: LeaderboardSnapshot,
  periods: LeaderboardPeriod[],
  archivedPeriods: LeaderboardPeriod[],
  targetPeriod: LeaderboardPeriod
): LeaderboardSnapshot {
  return {
    ...snapshot,
    available_periods: periods,
    archived_periods: archivedPeriods,
    active_period: targetPeriod,
  }
}

export async function getLeaderboardSnapshot(
  metric: MetricType,
  periodKey?: string,
  forceRefresh = false
): Promise<LeaderboardSnapshot> {
  const now = new Date()
  const { periods, archivedPeriods } = await resolveLeaderboardPeriods(now)
  const allPeriods = [...periods, ...archivedPeriods]

  // Find requested period (across active & archived seasons) or fallback to index 0
  const targetPeriod = periodKey
    ? allPeriods.find(
        (p) =>
          p.id === periodKey ||
          (p.code && p.code.toLowerCase() === periodKey.toLowerCase()) ||
          (!p.is_archived && p.key.toLowerCase() === periodKey.toLowerCase())
      ) || periods[0]
    : periods[0]

  const cacheKey = leaderboardCacheKey(metric, targetPeriod.key, targetPeriod.code || targetPeriod.id)
  if (!forceRefresh) {
    let consultMemoryCache = redis.status !== "ready"
    if (redis.status === "ready") {
      try {
        const raw = await redis.get(cacheKey)
        if (raw) {
          const parsed = JSON.parse(raw) as LeaderboardSnapshot
          const isStale = parsed.entries?.some((e) => !e.role || !e.username)
          if (!isStale) {
            return attachArchivedMetadata(parsed, periods, archivedPeriods, targetPeriod)
          }
        }
        // Evict RAM cache on Redis miss/invalidation so stale entries aren't served when Redis is ready
        memoryLeaderboardCache.delete(cacheKey)
      } catch (err) {
        console.warn("⚠️ Redis cache read error:", err)
        consultMemoryCache = true
      }
    }

    if (consultMemoryCache) {
      const cachedMem = getValidMemorySnapshot(cacheKey)
      if (cachedMem) {
        const isStale = cachedMem.entries?.some((e) => !e.role || !e.username)
        if (!isStale) {
          return attachArchivedMetadata(cachedMem, periods, archivedPeriods, targetPeriod)
        }
        memoryLeaderboardCache.delete(cacheKey)
      }
    }
  }

  // Cold start or stale cache fallback: compute and cache now
  try {
    await computeAndCacheLeaderboard(targetPeriod)
  } catch (error) {
    const cachedMem = getValidMemorySnapshot(cacheKey)
    if (!cachedMem) throw error
    return attachArchivedMetadata(cachedMem, periods, archivedPeriods, targetPeriod)
  }

  try {
    if (redis.status === "ready") {
      const raw = await redis.get(cacheKey).catch(() => null)
      if (raw) {
        const parsed = JSON.parse(raw) as LeaderboardSnapshot
        return attachArchivedMetadata(parsed, periods, archivedPeriods, targetPeriod)
      }
    }
  } catch {}

  const cachedMem = getValidMemorySnapshot(cacheKey)
  if (cachedMem) {
    return attachArchivedMetadata(cachedMem, periods, archivedPeriods, targetPeriod)
  }

  throw new AppError("Leaderboard unavailable.", 503, "LEADERBOARD_UNAVAILABLE")
}

export function normalizeLeaderboardRole(role: string): string {
  const clean = role.trim().toLowerCase()
  if (clean === "umat" || clean === "member") return "member"
  if (clean === "aktivis" || clean === "activist") return "activist"
  if (clean === "pengurus" || clean === "organizer") return "organizer"
  if (clean === "admin") return "admin"
  return clean
}

export function filterAndRankLeaderboardEntries(
  entries: LeaderboardUserEntry[],
  rolesParam?: string,
  limit: number = 10,
  userId?: string
) {
  const requestedRoles = new Set(
    (rolesParam || "")
      .split(",")
      .map((r) => normalizeLeaderboardRole(r))
      .filter(Boolean)
  )

  const scopedEntries = rankLeaderboardEntries((entries || []).filter((entry) => {
    if (requestedRoles.size === 0 || requestedRoles.has("all")) return true
    const entryRole = normalizeLeaderboardRole(entry.role || "member")
    return requestedRoles.has(entryRole) || (requestedRoles.has("organizer") && entryRole === "admin")
  }))

  const rankedEntries = scopedEntries.filter((entry) => entry.value > 0 && entry.rank > 0)
  const visibleEntries = rankedEntries.slice(0, limit)
  const myRankedIndex = userId ? rankedEntries.findIndex((entry) => entry.user_id === userId) : -1
  const myEntry = userId ? scopedEntries.find((entry) => entry.user_id === userId) : undefined
  const myRank = myEntry
    ? {
        rank: myEntry.value > 0 ? myEntry.rank : 0,
        value: myEntry.value,
        is_in_top: myEntry.value > 0 && myRankedIndex >= 0 && myRankedIndex < limit,
        username: myEntry.username,
        name: myEntry.name,
        initials: myEntry.initials,
        role: myEntry.role,
      }
    : null

  return {
    visibleEntries,
    myRank,
    scopedEntries,
  }
}
