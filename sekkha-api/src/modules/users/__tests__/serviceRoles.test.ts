import { expect, mock, test } from "bun:test"
import { prisma } from "../../../lib/prisma"
import { userModels } from "../models"
import { userServices } from "../services"

test("ranks final service roles independently across overlapping periods", async () => {
  const originalSeason = prisma.season.findFirst
  const originalAttendances = prisma.attendance.findMany
  const findSeason = mock(async () => null)
  prisma.season.findFirst = findSeason as typeof originalSeason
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
    prisma.attendance.findMany = originalAttendances
  }
})

test("profile periods and heatmap switch at midnight WIB", async () => {
  const originalAttendances = prisma.attendance.findMany
  const originalHeatmap = userModels.findUserAttendancesByDateRange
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
    prisma.attendance.findMany = originalAttendances
    userModels.findUserAttendancesByDateRange = originalHeatmap
  }
})
