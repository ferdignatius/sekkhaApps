import { Prisma } from "@prisma/client"
import type { PointTransaction } from "@prisma/client"
import { AppError } from "../../../lib/AppError"
import { prisma } from "../../../lib/prisma"
import { semesterBounds } from "../../../lib/seasonPeriods"

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const DAILY_POINT_CAP = 150

export function getStartOfCurrentWibDayUtc(now = new Date()) {
  return new Date(Math.floor((now.getTime() + WIB_OFFSET_MS) / DAY_MS) * DAY_MS - WIB_OFFSET_MS)
}

export function isInCurrentSemester(eventDate: Date, now = new Date()) {
  const { start, end } = semesterBounds(now)
  return eventDate >= start && eventDate <= end
}

export async function lockPointAccounts(tx: Prisma.TransactionClient, userIds: string[]) {
  if (userIds.length === 0) return
  // All event point writers lock accounts in the same order before reading the daily cap.
  await tx.$queryRaw`SELECT id FROM users WHERE id IN (${Prisma.join(userIds)}) ORDER BY id FOR UPDATE`
}

export async function getDailyActivityPoints(
  tx: Prisma.TransactionClient,
  userIds: string[],
  eventDate: Date
) {
  const start = getStartOfCurrentWibDayUtc(eventDate)
  const day = { gte: start, lt: new Date(start.getTime() + DAY_MS) }
  const dailyAttendances = await tx.attendance.findMany({
    where: { userId: { in: userIds }, isFinalized: true, event: { eventDate: day } },
    select: { id: true },
  })
  const sums = await tx.pointTransaction.groupBy({
    by: ["userId"],
    where: {
      userId: { in: userIds },
      type: "attendance",
      OR: [
        { referenceId: { in: dailyAttendances.map(({ id }) => id) }, correctedAttendanceId: null },
        { effectiveAt: day, correctedAttendanceId: { not: null } },
      ],
    },
    _sum: { amount: true },
  })
  return new Map(sums.map((row) => [row.userId, row._sum.amount ?? 0]))
}

export function remainingActivityPoints(earned: number) {
  return Math.max(0, DAILY_POINT_CAP - earned)
}

export function correctionDelta(
  base: number,
  original: number,
  adjustments: number,
  earned: number,
  bonus: number
) {
  const currentBonus = original - Math.min(base, original) + adjustments
  const newBonus = Math.min(bonus, remainingActivityPoints(earned - currentBonus))
  return newBonus - currentBonus
}

export type ServiceRoleChange = {
  user_id: string
  previous_badge_activity_id: string | null
  badge_activity_id: string | null
}

type CorrectionInput =
  | { reason: string; preview: true }
  | { reason: string; request_id: string; expected_deltas: number[] }

type CorrectionRow = ServiceRoleChange & {
  attendance_id: string
  badge_activity: string | null
  badge_bonus_points: number
  point_delta: number
}

function conflict(message: string): never {
  throw new AppError(message, 409, "SERVICE_ROLE_CONFLICT")
}

export async function lockServiceRoleEvent(tx: Prisma.TransactionClient, eventId: string) {
  await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`
  const event = await tx.event.findUnique({ where: { id: eventId } })
  if (!event) throw new AppError("Event not found.", 404, "EVENT_NOT_FOUND")
  return event
}

export async function changeServiceRoles(
  actorId: string,
  actorRole: string,
  eventId: string,
  changes: ServiceRoleChange[],
  correction?: CorrectionInput
) {
  if (actorRole !== "admin" && (actorRole !== "organizer" || correction)) {
    throw new AppError("Access denied.", 403, "FORBIDDEN")
  }
  return prisma.$transaction(
    async (tx) => {
      const event = await lockServiceRoleEvent(tx, eventId)
      const commit = correction && "request_id" in correction ? correction : null
      if (commit) {
        const receipt = await tx.serviceRoleCorrection.findUnique({
          where: { eventId_requestId: { eventId, requestId: commit.request_id } },
        })
        if (receipt) {
          const rows = receipt.changes as CorrectionRow[]
          if (
            receipt.actorId !== actorId ||
            receipt.reason !== commit.reason ||
            rows.length !== changes.length ||
            rows.some(
              (row, i) =>
                row.user_id !== changes[i].user_id ||
                row.previous_badge_activity_id !== changes[i].previous_badge_activity_id ||
                row.badge_activity_id !== changes[i].badge_activity_id ||
                row.point_delta !== commit.expected_deltas[i]
            )
          ) {
            conflict("This correction request ID was already used.")
          }
          return rows
        }
      }
      if (
        correction
          ? event.status !== "closed" || !isInCurrentSemester(event.eventDate)
          : event.status !== "active"
      ) {
        conflict(
          correction
            ? "Only finalized events in the current semester can be corrected."
            : "Only active events can be edited."
        )
      }

      const userIds = changes.map((change) => change.user_id)
      const badgeIds = [
        ...new Set(
          changes.flatMap((change) => (change.badge_activity_id ? [change.badge_activity_id] : []))
        ),
      ]
      if (badgeIds.length) {
        await tx.$queryRaw`SELECT id FROM badge_activities WHERE id IN (${Prisma.join(badgeIds)}) ORDER BY id FOR SHARE`
      }
      const [attendances, badges] = await Promise.all([
        tx.attendance.findMany({ where: { eventId, userId: { in: userIds } } }),
        tx.badgeActivity.findMany({ where: { id: { in: badgeIds }, isActive: true } }),
      ])
      const attendanceByUser = new Map(attendances.map((att) => [att.userId, att]))
      const badgeById = new Map(badges.map((badge) => [badge.id, badge]))

      const assignments = changes.map((change) => {
        const attendance = attendanceByUser.get(change.user_id)
        if (
          !attendance ||
          attendance.isFinalized !== Boolean(correction) ||
          attendance.badgeActivityId !== change.previous_badge_activity_id
        ) {
          conflict("An attendee or service role changed. Reload the attendees and try again.")
        }
        const badge = change.badge_activity_id ? badgeById.get(change.badge_activity_id) : null
        if (change.badge_activity_id && !badge) {
          conflict("A selected service role is unavailable. Reload the attendees and try again.")
        }
        return { change, attendance, badge }
      })

      const originals = new Map<string, PointTransaction>()
      const adjustments = new Map<string, number>()
      let dailyPoints = new Map<string, number>()
      if (correction) {
        await lockPointAccounts(tx, userIds)
        const ids = attendances.map((att) => att.id)
        const ledger = await tx.pointTransaction.findMany({
          where: {
            type: "attendance",
            OR: [{ referenceId: { in: ids } }, { correctedAttendanceId: { in: ids } }],
          },
        })
        for (const entry of ledger) {
          if (entry.correctedAttendanceId) {
            const id = entry.correctedAttendanceId
            adjustments.set(id, (adjustments.get(id) ?? 0) + entry.amount)
          } else if (entry.referenceId) {
            originals.set(entry.referenceId, entry)
          }
        }
        dailyPoints = await getDailyActivityPoints(tx, userIds, event.eventDate)
      }

      const rows = assignments.map(({ change, attendance, badge }, i): CorrectionRow => {
        const original = originals.get(attendance.id)
        if (correction && !original)
          conflict("Attendance points are missing for an attendee. Reload and try again.")
        const bonus = badge?.bonusPoints ?? 0
        const delta = original
          ? correctionDelta(
              attendance.pointsEarned,
              original.amount,
              adjustments.get(attendance.id) ?? 0,
              dailyPoints.get(attendance.userId) ?? 0,
              bonus
            )
          : 0
        if (commit && commit.expected_deltas[i] !== delta) {
          conflict("The point totals changed. Review the updated point changes before confirming.")
        }
        return {
          ...change,
          attendance_id: attendance.id,
          badge_activity: badge?.label ?? null,
          badge_bonus_points: bonus,
          point_delta: delta,
        }
      })
      if (correction && "preview" in correction) return rows

      const idsByBadge = new Map<string | null, string[]>()
      const usersByDelta = new Map<number, string[]>()
      const ledger: Prisma.PointTransactionCreateManyInput[] = []
      for (const row of rows) {
        const badgeId = row.badge_activity_id
        const ids = idsByBadge.get(badgeId) ?? []
        ids.push(row.attendance_id)
        idsByBadge.set(badgeId, ids)
        if (!commit || row.point_delta === 0) continue

        ledger.push({
          userId: row.user_id,
          amount: row.point_delta,
          type: "attendance",
          description: `Service role correction: ${event.title}`,
          referenceId: `service_role_correction:${eventId}:${commit.request_id}`,
          correctedAttendanceId: row.attendance_id,
          effectiveAt: event.eventDate,
        })
        const users = usersByDelta.get(row.point_delta) ?? []
        users.push(row.user_id)
        usersByDelta.set(row.point_delta, users)
      }
      for (const [badgeId, ids] of idsByBadge) {
        const updated = await tx.attendance.updateMany({
          where: { id: { in: ids } },
          data: {
            badgeActivityId: badgeId,
            badgeBonusPoints: (badgeId ? badgeById.get(badgeId)?.bonusPoints : 0) ?? 0,
          },
        })
        if (updated.count !== ids.length) conflict("The attendees changed. Reload and try again.")
      }
      if (commit) {
        if (ledger.length) await tx.pointTransaction.createMany({ data: ledger })
        for (const [delta, users] of usersByDelta) {
          const updated = await tx.userStats.updateMany({
            where: { userId: { in: users } },
            data: { points: { increment: delta } },
          })
          if (updated.count !== users.length)
            conflict("An attendee's point balance is unavailable.")
        }
        await tx.serviceRoleCorrection.create({
          data: {
            eventId,
            requestId: commit.request_id,
            actorId,
            reason: commit.reason,
            changes: rows,
          },
        })
      }
      return rows
    },
    { timeout: 20_000 }
  )
}
