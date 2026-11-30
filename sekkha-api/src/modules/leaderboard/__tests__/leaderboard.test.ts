import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import { EventEmitter } from "events"
import { Prisma } from "@prisma/client"
import { prisma } from "../../../lib/prisma"
import {
  resolveLeaderboardPeriods,
  resolveActiveSeason,
  computeAndCacheLeaderboard,
  getLeaderboardSnapshot,
  clearMemoryLeaderboardCache,
  filterAndRankLeaderboardEntries,
} from "../services"
import { leaderboardModule } from "../module"
import { leaderboardModels } from "../models"
import { redis } from "../../../lib/redis"
import { eventbus, DomainEvents } from "../../../core/eventbus"

describe("Leaderboard Module — Unit Tests", () => {
  const originalFindActiveSeason = leaderboardModels.findActiveSeason
  const originalFindScheduledSeason = leaderboardModels.findScheduledSeason
  const originalFindPastSeasons = leaderboardModels.findPastSeasons
  const originalDeactivateOtherSeasons = leaderboardModels.deactivateOtherSeasons
  const originalDeactivateAllSeasons = leaderboardModels.deactivateAllSeasons
  const originalActivateSeason = leaderboardModels.activateSeason
  const originalCreateSeason = leaderboardModels.createSeason
  const originalFindLeaderboardUsers = leaderboardModels.findLeaderboardUsers
  const originalFindAttendanceCountsByUser = leaderboardModels.findAttendanceCountsByUser
  const originalCountTotalAttendances = leaderboardModels.countTotalAttendances
  const originalFindPointTotalsByUser = leaderboardModels.findPointTotalsByUser

  const originalRedisGet = redis.get
  const originalRedisSet = redis.set

  beforeEach(() => {
    clearMemoryLeaderboardCache()
    // Default model mocks: in-memory safe
    leaderboardModels.findActiveSeason = async () => null
    leaderboardModels.findScheduledSeason = async () => null
    leaderboardModels.findPastSeasons = async () => []
    leaderboardModels.deactivateOtherSeasons = async () => ({ count: 0 } as any)
    leaderboardModels.deactivateAllSeasons = async () => ({ count: 0 } as any)
    leaderboardModels.activateSeason = async (id: string) => ({ id, isActive: true } as any)
    leaderboardModels.createSeason = async (data: any) => ({ id: "season_created", ...data } as any)
    leaderboardModels.findLeaderboardUsers = async () => []
    leaderboardModels.findAttendanceCountsByUser = async () => []
    leaderboardModels.countTotalAttendances = async () => 0
    leaderboardModels.findPointTotalsByUser = async () => []

    // Ensure redis mock does not hit external network
    redis.get = (async () => null) as any
    redis.set = (async () => "OK") as any
  })

  afterEach(() => {
    leaderboardModels.findActiveSeason = originalFindActiveSeason
    leaderboardModels.findScheduledSeason = originalFindScheduledSeason
    leaderboardModels.findPastSeasons = originalFindPastSeasons
    leaderboardModels.deactivateOtherSeasons = originalDeactivateOtherSeasons
    leaderboardModels.deactivateAllSeasons = originalDeactivateAllSeasons
    leaderboardModels.activateSeason = originalActivateSeason
    leaderboardModels.createSeason = originalCreateSeason
    leaderboardModels.findLeaderboardUsers = originalFindLeaderboardUsers
    leaderboardModels.findAttendanceCountsByUser = originalFindAttendanceCountsByUser
    leaderboardModels.countTotalAttendances = originalCountTotalAttendances
    leaderboardModels.findPointTotalsByUser = originalFindPointTotalsByUser

    redis.get = originalRedisGet
    redis.set = originalRedisSet
  })

  describe("1. Period Resolution & Switchover", () => {
    it("resolves semester 1 for dates between January and June", async () => {
      // 15 March 2026 -> Sem 1
      const marchDate = new Date(2026, 2, 15, 10, 0, 0)
      const { periods, activeCustom } = await resolveLeaderboardPeriods(marchDate)

      expect(activeCustom).toBeNull()
      expect(periods.length).toBe(2)

      const semester = periods.find((p) => p.key === "semester")!
      expect(semester).toBeDefined()
      expect(semester.id).toBe("sem-2026-1")
      expect(semester.code).toBe("S2026-SEM1")
      expect(semester.name).toBe("Semester 1 · 2026")
      expect(semester.is_active).toBe(true)
      expect(semester.start_date).toBe("2025-12-31T17:00:00.000Z")
      expect(semester.end_date).toBe("2026-06-30T16:59:59.999Z")
    })

    it("resolves semester 2 switchover for dates from July to December", async () => {
      // 1 July 2026 switchover boundary
      const julyBoundary = new Date("2026-06-30T17:00:00.000Z")
      const { periods } = await resolveLeaderboardPeriods(julyBoundary)

      const semester = periods.find((p) => p.key === "semester")!
      expect(semester).toBeDefined()
      expect(semester.id).toBe("sem-2026-2")
      expect(semester.code).toBe("S2026-SEM2")
      expect(semester.name).toBe("Semester 2 · 2026")
      expect(semester.start_date).toBe("2026-06-30T17:00:00.000Z")
      expect(semester.end_date).toBe("2026-12-31T16:59:59.999Z")
    })

    it("resolves annual period boundaries covering the entire calendar year", async () => {
      const midYear = new Date(2026, 7, 20)
      const { periods } = await resolveLeaderboardPeriods(midYear)

      const annual = periods.find((p) => p.key === "annual")!
      expect(annual).toBeDefined()
      expect(annual.id).toBe("annual-2026")
      expect(annual.code).toBe("S2026-ANNUAL")
      expect(annual.is_active).toBe(false)

      expect(annual.start_date).toBe("2025-12-31T17:00:00.000Z")
      expect(annual.end_date).toBe("2026-12-31T16:59:59.999Z")
    })

    it("prepends active custom season with dynamic tab priority [custom, semester, annual]", async () => {
      const now = new Date(2026, 3, 10)
      leaderboardModels.findActiveSeason = async () =>
        ({
          id: "season_custom_1",
          name: "Vassa Retreat 2026",
          code: "VASSA-2026",
          startDate: new Date(2026, 3, 1),
          endDate: new Date(2026, 4, 30),
          isActive: true,
          targetAttendance: 300,
          description: "Special retreat season",
        }) as any

      const { periods, activeCustom } = await resolveLeaderboardPeriods(now)
      expect(activeCustom).not.toBeNull()
      expect(activeCustom.id).toBe("season_custom_1")
      expect(periods.length).toBe(3)
      expect(periods[0].key).toBe("custom")
      expect(periods[0].id).toBe("season_custom_1")
      expect(periods[0].is_active).toBe(true)
      expect(periods[1].key).toBe("semester")
      expect(periods[1].is_active).toBe(false)
      expect(periods[2].key).toBe("annual")
    })

    it("gracefully deactivates expired custom season when endDate < now", async () => {
      let deactivated = false
      leaderboardModels.findActiveSeason = async () =>
        ({
          id: "season_expired",
          name: "Old Season",
          code: "OLD-2025",
          startDate: new Date(2025, 0, 1),
          endDate: new Date(2025, 5, 30),
          isActive: true,
          targetAttendance: 100,
        }) as any
      leaderboardModels.deactivateAllSeasons = async () => {
        deactivated = true
        return { count: 1 } as any
      }

      const now = new Date(2026, 0, 1)
      const { periods, activeCustom } = await resolveLeaderboardPeriods(now)
      expect(activeCustom).toBeNull()
      expect(periods.some((p) => p.key === "custom")).toBe(false)
      expect(deactivated).toBe(true)
    })
  })

  describe("2. Season Auto-Activation & Fallback Creation", () => {
    it("returns active season directly if ongoing", async () => {
      const now = new Date(2026, 2, 1)
      const ongoingSeason = {
        id: "season_active",
        startDate: new Date(2026, 0, 1),
        endDate: new Date(2026, 5, 30),
        isActive: true,
      }
      leaderboardModels.findActiveSeason = async () => ongoingSeason as any

      const res = await resolveActiveSeason(now)
      expect(res.id).toBe("season_active")
    })

    it("activates scheduled season if current active is expired", async () => {
      const now = new Date(2026, 3, 5)
      leaderboardModels.findActiveSeason = async () => null
      leaderboardModels.findScheduledSeason = async () =>
        ({
          id: "season_scheduled_q2",
          startDate: new Date(2026, 3, 1),
          endDate: new Date(2026, 5, 30),
        }) as any

      let activatedId = ""
      leaderboardModels.activateSeason = async (id: string) => {
        activatedId = id
        return { id, isActive: true } as any
      }

      const res = await resolveActiveSeason(now)
      expect(activatedId).toBe("season_scheduled_q2")
      expect(res.id).toBe("season_scheduled_q2")
    })

    it("auto-creates quarterly season if no active or scheduled season exists", async () => {
      const now = new Date(2026, 7, 15) // August -> Q3
      leaderboardModels.findActiveSeason = async () => null
      leaderboardModels.findScheduledSeason = async () => null

      let createdData: any = null
      leaderboardModels.createSeason = async (data: any) => {
        createdData = data
        return { id: "season_auto_created", ...data } as any
      }

      const res = await resolveActiveSeason(now)
      expect(res.id).toBe("season_auto_created")
      expect(createdData.code).toBe("S2026-Q3")
      expect(createdData.name).toBe("Season 3 · 2026")
      expect(createdData.isActive).toBe(true)
    })
  })

  describe("3. Aggregation, Tie-Breakers & Zero State Handling", () => {
    it("handles users with 0 points and 0 attendances without NaN or crash", async () => {
      leaderboardModels.findLeaderboardUsers = async () => [
        {
          id: "u_zero",
          username: "novice_member",
          role: "member",
          profile: { name: "Novice Member" },
          stats: { points: 0, currentStreak: 0, totalAttendances: 0 },
        },
      ]
      leaderboardModels.findAttendanceCountsByUser = async () => []
      leaderboardModels.countTotalAttendances = async () => 0
      leaderboardModels.findPointTotalsByUser = async () => []

      await computeAndCacheLeaderboard()
      const snapshot = await getLeaderboardSnapshot("points")

      expect(snapshot.entries.length).toBe(1)
      expect(snapshot.entries[0].user_id).toBe("u_zero")
      expect(snapshot.entries[0].value).toBe(0)
      expect(snapshot.entries[0].attendances_count).toBe(0)
      expect(snapshot.entries[0].rank).toBe(0)
      expect(snapshot.community_total).toBe(0)

      const filtered = filterAndRankLeaderboardEntries(snapshot.entries, "member", 10, "u_zero")
      expect(filtered.visibleEntries).toHaveLength(0)
      expect(filtered.myRank).toMatchObject({ rank: 0, value: 0, is_in_top: false })
    })

    it("ranks users by value descending and assigns dense ranks for tie scores", async () => {
      leaderboardModels.findLeaderboardUsers = async () => [
        {
          id: "u_1",
          username: "ananda",
          role: "member",
          profile: { name: "Ananda Thera" },
          stats: { points: 150, currentStreak: 2, totalAttendances: 5 },
        },
        {
          id: "u_2",
          username: "sariputta",
          role: "organizer",
          profile: { name: "Sariputta Thera" },
          stats: { points: 300, currentStreak: 5, totalAttendances: 10 },
        },
        {
          id: "u_3",
          username: "moggallana",
          role: "activist",
          profile: { name: "Moggallana Thera" },
          stats: { points: 300, currentStreak: 4, totalAttendances: 9 },
        },
      ]
      leaderboardModels.findPointTotalsByUser = async () => [
        { userId: "u_1", _sum: { amount: 150 } },
        { userId: "u_2", _sum: { amount: 300 } },
        { userId: "u_3", _sum: { amount: 300 } },
      ] as any

      await computeAndCacheLeaderboard()
      const snapshot = await getLeaderboardSnapshot("points")

      expect(snapshot.entries.length).toBe(3)
      // Top two share rank 1 because both have 300 points.
      expect(snapshot.entries[0].value).toBe(300)
      expect(snapshot.entries[0].rank).toBe(1)
      expect(snapshot.entries[1].value).toBe(300)
      expect(snapshot.entries[1].rank).toBe(1)
      // Next distinct score.
      expect(snapshot.entries[2].value).toBe(150)
      expect(snapshot.entries[2].rank).toBe(2)
    })

    it("shares ranks on both metrics and orders ties by username", async () => {
      leaderboardModels.findLeaderboardUsers = async () => [
        {
          id: "u_tied_high_streak",
          username: "streak_master",
          role: "member",
          profile: { name: "Streak Master" },
          stats: { points: 500, currentStreak: 12, totalAttendances: 8 },
        },
        {
          id: "u_tied_low_streak",
          username: "points_master",
          role: "member",
          profile: { name: "Points Master" },
          stats: { points: 500, currentStreak: 2, totalAttendances: 8 },
        },
      ]
      leaderboardModels.findPointTotalsByUser = async () => [
        { userId: "u_tied_high_streak", _sum: { amount: 500 } },
        { userId: "u_tied_low_streak", _sum: { amount: 500 } },
      ] as any
      leaderboardModels.findAttendanceCountsByUser = async () => [
        { userId: "u_tied_high_streak", _count: { _all: 8 } },
        { userId: "u_tied_low_streak", _count: { _all: 8 } },
      ] as any

      await computeAndCacheLeaderboard()

      const pointsSnapshot = await getLeaderboardSnapshot("points")
      expect(pointsSnapshot.entries[0].user_id).toBe("u_tied_low_streak")
      expect(pointsSnapshot.entries[0].value).toBe(500)
      expect(pointsSnapshot.entries.map(({ rank }) => rank)).toEqual([1, 1])

      const attendanceSnapshot = await getLeaderboardSnapshot("attendance")
      expect(attendanceSnapshot.entries[0].user_id).toBe("u_tied_low_streak")
      expect(attendanceSnapshot.entries[0].value).toBe(8)
      expect(attendanceSnapshot.entries.map(({ rank }) => rank)).toEqual([1, 1])
    })

    it("caps names at ten and keeps the actual shared rank outside the cap", () => {
      const ranked = filterAndRankLeaderboardEntries(
        Array.from({ length: 13 }, (_, index) => ({
          user_id: `u${index}`,
          username: `member_${String(index).padStart(2, "0")}`,
          name: "Member",
          initials: "ME",
          rank: index + 1,
          value: index === 0 ? 200 : index === 12 ? 150 : 180,
          attendances_count: 0,
          role: index === 0 ? "admin" : "member",
        })).reverse(),
        "member",
        10,
        "u11"
      )
      expect(ranked.visibleEntries).toHaveLength(10)
      expect(ranked.visibleEntries.map(({ user_id }) => user_id)).toEqual(Array.from({ length: 10 }, (_, i) => `u${i + 1}`))
      expect(ranked.visibleEntries[0]).toMatchObject({ rank: 1, group_size: 11 })
      expect(ranked.scopedEntries.at(-1)?.rank).toBe(2)
      expect(ranked.myRank).toMatchObject({ rank: 1, is_in_top: false })
      expect(filterAndRankLeaderboardEntries(ranked.scopedEntries, "admin", 10, "u11").myRank).toBeNull()
    })
  })

  describe("4. Cache Miss, Redis Down & In-Memory Fallback", () => {
    it("returns the existing leaderboard before the effective-date migration", async () => {
      const originalGroupBy = prisma.pointTransaction.groupBy
      leaderboardModels.findPointTotalsByUser = originalFindPointTotalsByUser
      leaderboardModels.findLeaderboardUsers = async () => [{
        id: "member_1",
        username: "member_one",
        role: "member",
        profile: null,
        stats: null,
      }]
      prisma.pointTransaction.groupBy = (async ({ where }: { where?: Prisma.PointTransactionWhereInput }) => {
        if (where?.OR) {
          throw new Prisma.PrismaClientKnownRequestError("Missing point_transactions.effective_at", {
            code: "P2022", clientVersion: "6.9.0", meta: { column: "point_transactions.effective_at" },
          })
        }
        expect(where?.createdAt).toMatchObject({ gte: expect.any(Date), lte: expect.any(Date) })
        return [{ userId: "member_1", _sum: { amount: 180 } }]
      }) as unknown as typeof originalGroupBy
      try {
        const snapshot = await getLeaderboardSnapshot("points")
        expect(snapshot.entries).toEqual([expect.objectContaining({ value: 180, rank: 1 })])
      } finally {
        prisma.pointTransaction.groupBy = originalGroupBy
      }
    })

    it("reports failed calculation as an error instead of empty standings", async () => {
      leaderboardModels.findPointTotalsByUser = async () => {
        throw new Error("Point totals unavailable")
      }
      await expect(getLeaderboardSnapshot("points")).rejects.toThrow("Point totals unavailable")
    })

    it("falls back to in-memory cache and recomputation when Redis throws", async () => {
      // Simulate Redis being completely offline / throwing error
      redis.get = (async () => {
        throw new Error("ECONNREFUSED 127.0.0.1:6379")
      }) as any
      redis.set = (async () => {
        throw new Error("ECONNREFUSED 127.0.0.1:6379")
      }) as any

      leaderboardModels.findLeaderboardUsers = async () => [
        {
          id: "u_fallback",
          username: "fallback_user",
          role: "member",
          profile: { name: "Fallback User" },
          stats: { points: 80, currentStreak: 3, totalAttendances: 4 },
        },
      ]
      leaderboardModels.findPointTotalsByUser = async () => [
        { userId: "u_fallback", _sum: { amount: 80 } },
      ] as any

      const snapshot = await getLeaderboardSnapshot("points", undefined, true)
      expect(snapshot).toBeDefined()
      expect(snapshot.entries.length).toBe(1)
      expect(snapshot.entries[0].user_id).toBe("u_fallback")
      expect(snapshot.entries[0].value).toBe(80)
    })

    it("serves cached snapshot from Redis if present and fresh", async () => {
      const origStatus = (redis as any).status
      ;(redis as any).status = "ready"
      try {
        const now = new Date()
        const { periods } = await resolveLeaderboardPeriods(now)
        const targetPeriod = periods[0]

        const mockSnapshot = {
          entries: [
            {
              user_id: "u_cached",
              username: "cached_hero",
              name: "Cached Hero",
              initials: "CH",
              rank: 1,
              value: 999,
              attendances_count: 20,
              avatar_url: null,
              role: "member",
            },
          ],
          community_total: 20,
          season: {
            id: targetPeriod.id,
            name: targetPeriod.name,
            code: targetPeriod.code,
            start_date: targetPeriod.start_date,
            end_date: targetPeriod.end_date,
            days_left: targetPeriod.days_left,
            target_attendance: targetPeriod.target_attendance,
          },
          available_periods: [],
          active_period: targetPeriod,
          calculated_at: new Date().toISOString(),
        }

        redis.get = (async () => JSON.stringify(mockSnapshot)) as any

        let dbCalled = false
        leaderboardModels.findLeaderboardUsers = async () => {
          dbCalled = true
          return []
        }

        const snapshot = await getLeaderboardSnapshot("points", targetPeriod.id)
        expect(snapshot.entries[0].username).toBe("cached_hero")
        expect(snapshot.entries[0].value).toBe(999)
        expect(dbCalled).toBe(false)
      } finally {
        ;(redis as any).status = origStatus
      }
    })

    it("resolves archived/past seasons and queries historical standings by archived period id or code", async () => {
      leaderboardModels.findPastSeasons = async () =>
        [
          {
            id: "season_past_2025",
            name: "Vassa Retreat 2025",
            code: "VASSA-2025",
            startDate: new Date("2025-07-01T00:00:00.000Z"),
            endDate: new Date("2025-09-30T23:59:59.000Z"),
            isActive: false,
            targetAttendance: 250,
            description: "Completed retreat season",
          },
        ] as any

      leaderboardModels.findLeaderboardUsers = async () =>
        [
          {
            id: "u_past_1",
            username: "past_champ",
            role: "member",
            profile: { name: "Past Champion" },
            stats: { points: 50, currentStreak: 2, totalAttendances: 3 },
          },
          {
            id: "u_past_2",
            username: "past_runner",
            role: "member",
            profile: { name: "Past Runner" },
            stats: { points: 0, totalAttendances: 0 },
          },
        ] as any

      leaderboardModels.findAttendanceCountsByUser = async () =>
        [{ userId: "u_past_1", _count: { _all: 14 } }] as any
      leaderboardModels.countTotalAttendances = async () => 14
      leaderboardModels.findPointTotalsByUser = async () =>
        [
          { userId: "u_past_1", _sum: { amount: 720 } },
          { userId: "u_past_2", _sum: { amount: 720 } },
        ] as any

      const snapshot = await getLeaderboardSnapshot("points", "VASSA-2025", true)
      expect(snapshot.archived_periods).toHaveLength(1)
      expect(snapshot.archived_periods?.[0].is_archived).toBe(true)
      expect(snapshot.active_period.id).toBe("season_past_2025")
      expect(snapshot.active_period.is_archived).toBe(true)
      expect(snapshot.entries[0].name).toBe("Past Champion")
      expect(snapshot.entries[0].value).toBe(720)
      expect(snapshot.entries.map(({ rank, group_size }) => [rank, group_size])).toEqual([[1, 2], [1, 2]])
    })

    it("stores 60s TTL in Redis and evicts expired in-memory cache after 60s", async () => {
      const origStatus = (redis as any).status
      const origDateNow = Date.now
      let capturedExFlag: unknown
      let capturedTtl: unknown
      let dbCalls = 0

      try {
        leaderboardModels.findLeaderboardUsers = async () => {
          dbCalls++
          return [
            {
              id: "u_ttl",
              username: "ttl_user",
              role: "member",
              profile: { name: "TTL User" },
              stats: { points: 100, currentStreak: 1, totalAttendances: 2 },
            },
          ]
        }
        leaderboardModels.findPointTotalsByUser = async () => [
          { userId: "u_ttl", _sum: { amount: 100 } },
        ] as any

        ;(redis as any).status = "ready"
        redis.set = (async (_key: string, _val: string, exFlag?: string, ttl?: number) => {
          capturedExFlag = exFlag
          capturedTtl = ttl
          return "OK"
        }) as any

        await computeAndCacheLeaderboard()
        expect(capturedExFlag).toBe("EX")
        expect(capturedTtl).toBe(60)
        expect(dbCalls).toBe(1)

        // When Redis is offline, memory cache serves within 60s and evicts after 60s
        ;(redis as any).status = "wait"
        const cachedSnap = await getLeaderboardSnapshot("points")
        expect(cachedSnap.entries[0].value).toBe(100)
        expect(dbCalls).toBe(1)

        const baseNow = origDateNow()
        Date.now = () => baseNow + 61_000
        await getLeaderboardSnapshot("points")
        expect(dbCalls).toBe(2)
      } finally {
        Date.now = origDateNow
        ;(redis as any).status = origStatus
      }
    })

    it("evicts stale RAM cache and recomputes on Redis null miss without mutating cached metadata", async () => {
      const origStatus = (redis as any).status
      let points = 120
      let dbCalls = 0

      try {
        leaderboardModels.findLeaderboardUsers = async () => {
          dbCalls++
          return [
            {
              id: "u_evict",
              username: "evict_user",
              role: "member",
              profile: { name: "Evict User" },
              stats: { points, currentStreak: 1, totalAttendances: 2 },
            },
          ]
        }
        leaderboardModels.findPointTotalsByUser = async () => [
          { userId: "u_evict", _sum: { amount: points } },
        ] as any

        // Warm memory cache while Redis is down
        ;(redis as any).status = "wait"
        const first = await getLeaderboardSnapshot("points")
        expect(first.entries[0].value).toBe(120)
        expect(dbCalls).toBe(1)

        // Ensure returned object is a shallow copy, not mutating cached entry
        const second = await getLeaderboardSnapshot("points")
        expect(second).not.toBe(first)

        // Now Redis is ready and returns null (invalidated in Redis): must recompute, NOT serve RAM 120
        points = 350
        ;(redis as any).status = "ready"
        redis.get = (async () => null) as any
        const fresh = await getLeaderboardSnapshot("points")
        expect(dbCalls).toBe(2)
        expect(fresh.entries[0].value).toBe(350)
      } finally {
        ;(redis as any).status = origStatus
      }
    })

    it("subscribes to USER_UPDATED, USER_DELETED, SEASON_UPDATED, and CONFIG_UPDATED to clear RAM and Redis cache", async () => {
      const origStatus = (redis as any).status
      const origScanStream = redis.scanStream
      const origDel = redis.del
      let points = 50
      let dbCalls = 0
      const scannedPatterns: string[] = []
      const deletedKeys: string[] = []

      try {
        leaderboardModels.findLeaderboardUsers = async () => {
          dbCalls++
          return [
            {
              id: "u_sub",
              username: "sub_user",
              role: "member",
              profile: { name: "Sub User" },
              stats: { points, currentStreak: 1, totalAttendances: 1 },
            },
          ]
        }
        leaderboardModels.findPointTotalsByUser = async () => [
          { userId: "u_sub", _sum: { amount: points } },
        ] as any

        leaderboardModule.subscribe?.()
        leaderboardModule.subscribe?.() // Verify idempotent registration

        ;(redis as any).status = "wait"
        const initial = await getLeaderboardSnapshot("points")
        expect(initial.entries[0].value).toBe(50)
        expect(dbCalls).toBe(1)

        ;(redis as any).status = "ready"
        redis.scanStream = ((opts: { match: string }) => {
          scannedPatterns.push(opts.match)
          const stream = new EventEmitter()
          queueMicrotask(() => {
            stream.emit("data", ["leaderboard:points:semester:sem-2026-2"])
            stream.emit("end")
          })
          return stream
        }) as any
        redis.del = (async (...keys: string[]) => {
          deletedKeys.push(...keys)
          return keys.length
        }) as any
        redis.get = (async () => null) as any

        points = 410
        eventbus.publish(DomainEvents.USER_UPDATED, { userId: "u_sub" })
        eventbus.publish(DomainEvents.SEASON_UPDATED, { seasonId: "s_1", action: "activated" })
        eventbus.publish(DomainEvents.CONFIG_UPDATED, { entity: "point_rule", action: "updated" })
        eventbus.publish(DomainEvents.USER_DELETED, { userId: "u_sub" })

        await new Promise((r) => setTimeout(r, 10))
        expect(scannedPatterns.filter((p) => p === "leaderboard:*").length).toBeGreaterThanOrEqual(4)
        expect(deletedKeys).toContain("leaderboard:points:semester:sem-2026-2")

        ;(redis as any).status = "wait"
        const refreshed = await getLeaderboardSnapshot("points")
        expect(dbCalls).toBe(2)
        expect(refreshed.entries[0].value).toBe(410)
      } finally {
        ;(redis as any).status = origStatus
        redis.scanStream = origScanStream
        redis.del = origDel
      }
    })
  })
})
