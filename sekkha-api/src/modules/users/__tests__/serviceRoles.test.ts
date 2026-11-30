import { expect, mock, test } from "bun:test"
import { prisma } from "../../../lib/prisma"
import { userModels } from "../models"
import { userServices } from "../services"

test("ranks final service roles independently across overlapping periods", async () => {
  const originalSeason = prisma.season.findFirst
  const originalBadges = prisma.badgeActivity.findMany
  const originalAttendances = prisma.attendance.findMany
  const findSeason = mock(async () => null)
  prisma.season.findFirst = findSeason as typeof originalSeason
  prisma.badgeActivity.findMany = (async () => []) as typeof originalBadges
  const findAttendances = mock(async ({ where }: { where?: unknown }) => {
    expect(where).toMatchObject({
      userId: "member",
      isFinalized: true,
      event: {
        status: "closed",
        eventDate: {
          gte: new Date("2025-12-31T17:00:00Z"),
          lte: new Date("2026-12-31T16:59:59.999Z"),
        },
      },
    })
    const attendance = (date: string, label: string) => ({
      event: { eventDate: new Date(date) },
      badgeActivity: { id: label, label },
    })
    return [
      attendance("2026-03-10", "Musician"),
      attendance("2026-08-20", "Musician"),
      attendance("2026-08-21", "Usher"),
      attendance("2026-07-04", "Audio"),
    ]
  })
  prisma.attendance.findMany = findAttendances as unknown as typeof originalAttendances
  try {
    const periods = await userServices.getServiceRoles("member", new Date("2026-09-01"))
    expect(
      periods.map(({ key, roles }) => [key, roles.map(({ label, count }) => [label, count])])
    ).toEqual([
      [
        "annual",
        [
          ["Musician", 2],
          ["Audio", 1],
          ["Usher", 1],
        ],
      ],
      [
        "semester",
        [
          ["Audio", 1],
          ["Musician", 1],
          ["Usher", 1],
        ],
      ],
    ])
    expect(findAttendances).toHaveBeenCalledTimes(1)
    expect(findSeason).not.toHaveBeenCalled()
  } finally {
    prisma.season.findFirst = originalSeason
    prisma.badgeActivity.findMany = originalBadges
    prisma.attendance.findMany = originalAttendances
  }
})

test("includes active badge activities with 0 count so radar chart renders by default", async () => {
  const originalBadges = prisma.badgeActivity.findMany
  const originalAttendances = prisma.attendance.findMany
  prisma.badgeActivity.findMany = (async () => [
    { id: "mc", label: "Master of Ceremony (MC)" },
    { id: "usher", label: "Usher" },
    { id: "audio", label: "Audio Operator" },
  ]) as unknown as typeof originalBadges
  prisma.attendance.findMany = (async () => [
    {
      event: { eventDate: new Date("2026-08-20") },
      badgeActivity: { id: "mc", label: "Master of Ceremony (MC)" },
    },
  ]) as unknown as typeof originalAttendances
  try {
    const periods = await userServices.getServiceRoles("member", new Date("2026-09-01"))
    expect(periods[0].roles).toEqual([
      { id: "mc", label: "Master of Ceremony (MC)", count: 1 },
      { id: "audio", label: "Audio Operator", count: 0 },
      { id: "usher", label: "Usher", count: 0 },
    ])
    expect(periods[1].roles).toEqual([
      { id: "mc", label: "Master of Ceremony (MC)", count: 1 },
      { id: "audio", label: "Audio Operator", count: 0 },
      { id: "usher", label: "Usher", count: 0 },
    ])
  } finally {
    prisma.badgeActivity.findMany = originalBadges
    prisma.attendance.findMany = originalAttendances
  }
})

test("profile periods and heatmap switch at midnight WIB", async () => {
  const originalBadges = prisma.badgeActivity.findMany
  const originalAttendances = prisma.attendance.findMany
  const originalHeatmap = userModels.findUserAttendancesByDateRange
  prisma.badgeActivity.findMany = (async () => []) as typeof originalBadges
  prisma.attendance.findMany = (async () => []) as typeof originalAttendances
  userModels.findUserAttendancesByDateRange = async () => []
  try {
    for (const [instant, year, semester] of [
      ["2026-06-30T16:59:59.999Z", 2026, 1],
      ["2026-06-30T17:00:00.000Z", 2026, 2],
      ["2026-12-31T16:59:59.999Z", 2026, 2],
      ["2026-12-31T17:00:00.000Z", 2027, 1],
    ] as const) {
      const now = new Date(instant)
      const periods = await userServices.getServiceRoles("member", now)
      const heatmap = await userServices.getWeeklyActivityHeatmap("member", undefined, now)
      expect(heatmap.year).toBe(year)
      expect(periods.map(({ id }) => id)).toEqual([`annual-${year}`, `sem-${year}-${semester}`])
    }
  } finally {
    prisma.badgeActivity.findMany = originalBadges
    prisma.attendance.findMany = originalAttendances
    userModels.findUserAttendancesByDateRange = originalHeatmap
  }
})
