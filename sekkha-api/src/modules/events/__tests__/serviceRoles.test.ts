import { expect, test } from "bun:test"
import { prisma } from "../../../lib/prisma"
import { changeServiceRoles, correctionDelta, isInCurrentSemester } from "../internal/serviceRoles"
import { BatchServiceRolesSchema } from "../models"

test("calculates signed corrections within the cap and preserves credited attendance", () => {
  expect(correctionDelta(50, 80, 0, 145, 60)).toBe(5)
  expect(correctionDelta(50, 80, 5, 150, 0)).toBe(-35)
  expect(correctionDelta(50, 20, 0, 150, 90)).toBe(0)
  expect(correctionDelta(50, 20, 0, 100, 90)).toBe(50)
  const boundary = new Date("2026-06-30T17:00:00.000Z")
  expect(isInCurrentSemester(new Date(boundary.getTime() - 1), boundary)).toBe(false)
  expect(isInCurrentSemester(boundary, boundary)).toBe(true)
})

test("validates the whole batch and records a finalized correction only once", async () => {
  const originalTransaction = prisma.$transaction
  const eventDate = new Date()
  const attendance = {
    id: "att",
    userId: "member",
    isFinalized: true,
    badgeActivityId: "old",
    pointsEarned: 50,
  }
  const change = { user_id: "member", previous_badge_activity_id: "old", badge_activity_id: "new" }
  const correction = {
    reason: "Wrong assignment",
    request_id: crypto.randomUUID(),
    expected_deltas: [5],
  }
  const calls: string[] = []
  let receipt: unknown
  prisma.$transaction = (async (run: (tx: unknown) => unknown) =>
    run({
      $queryRaw: async () => [],
      event: { findUnique: async () => ({ status: "closed", title: "Sunday Puja", eventDate }) },
      attendance: {
        findMany: async () => [attendance],
        updateMany: async () => {
          calls.push("badge")
          attendance.badgeActivityId = "new"
          return { count: 1 }
        },
      },
      badgeActivity: { findMany: async () => [{ id: "new", label: "Musician", bonusPoints: 60 }] },
      pointTransaction: {
        findMany: async () => [{ referenceId: "att", amount: 80 }],
        groupBy: async () => [{ userId: "member", _sum: { amount: 145 } }],
        createMany: async ({ data }: { data: { amount: number; effectiveAt: Date }[] }) => {
          expect(data[0]).toMatchObject({ amount: 5, effectiveAt: eventDate })
          calls.push("ledger")
        },
      },
      userStats: {
        updateMany: async () => {
          calls.push("balance")
          return { count: 1 }
        },
      },
      serviceRoleCorrection: {
        findUnique: async () => receipt,
        create: async ({ data }: { data: unknown }) => {
          calls.push("audit")
          receipt = data
        },
      },
    })) as typeof prisma.$transaction
  try {
    expect(BatchServiceRolesSchema.safeParse({ changes: [change, change] }).success).toBe(false)
    await expect(
      changeServiceRoles("organizer", "organizer", "event", [change], correction)
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      changeServiceRoles("admin", "admin", "event", [change, { ...change, user_id: "absent" }], {
        reason: correction.reason,
        preview: true,
      })
    ).rejects.toMatchObject({ status: 409 })
    const rows = await changeServiceRoles("admin", "admin", "event", [change], {
      reason: correction.reason,
      preview: true,
    })
    expect(rows[0].point_delta).toBe(5)
    expect(calls).toEqual([])
    await expect(
      changeServiceRoles("admin", "admin", "event", [change], {
        ...correction,
        expected_deltas: [0],
      })
    ).rejects.toMatchObject({ status: 409 })
    expect(calls).toEqual([])
    expect(await changeServiceRoles("admin", "admin", "event", [change], correction)).toEqual(rows)
    expect(await changeServiceRoles("admin", "admin", "event", [change], correction)).toEqual(rows)
    expect(calls).toEqual(["badge", "ledger", "balance", "audit"])
  } finally {
    prisma.$transaction = originalTransaction
  }
})
