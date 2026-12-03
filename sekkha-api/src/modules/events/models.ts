import { z } from "zod"
import { prisma } from "../../lib/prisma"
import type { Prisma } from "@prisma/client"

export const eventModels = {
  findEvents(
    whereClause: Prisma.EventWhereInput,
    skipOrOptions: number | { skip?: number; cursorId?: string } = 0,
    take = 50
  ) {
    const opts =
      typeof skipOrOptions === "number"
        ? { skip: skipOrOptions }
        : skipOrOptions
    return prisma.event.findMany({
      where: whereClause,
      select: {
        id: true,
        title: true,
        location: true,
        eventDate: true,
        status: true,
        pointReward: true,
        type: {
          select: {
            id: true,
            code: true,
            label: true,
            color: true,
          },
        },
      },
      orderBy: [{ eventDate: "asc" }, { id: "asc" }],
      ...(opts.cursorId
        ? { cursor: { id: opts.cursorId }, skip: 1 }
        : { skip: opts.skip ?? 0 }),
      take,
    })
  },

  findEventById(id: string) {
    return prisma.event.findUnique({
      where: { id },
      include: {
        type: true,
        season: true,
        _count: {
          select: { attendances: true },
        },
      },
    })
  },

  findEventBasic(id: string) {
    return prisma.event.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        eventDate: true,
        pointReward: true,
        maxLateMinutes: true,
        latePenaltyPoints: true,
        countsTowardStreak: true,
        status: true,
        type: { select: { code: true, label: true, defaultPointReward: true } },
      },
    })
  },

  findUserForAttendance(identifier: string) {
    const isNum = /^\d{1,18}$/.test(identifier)
    return prisma.user.findFirst({
      where: {
        anonymizedAt: null,
        OR: [
          { id: identifier },
          ...(isNum ? [{ userNumber: BigInt(identifier) }] : []),
          { username: identifier.toLowerCase() },
        ],
      },
      select: {
        id: true,
        userNumber: true,
        role: true,
        profile: {
          select: {
            name: true,
            school: { select: { name: true } },
          },
        },
      },
    })
  },

  findExistingAttendance(eventId: string, userId: string) {
    return prisma.attendance.findUnique({
      where: {
        userId_eventId: {
          userId,
          eventId,
        },
      },
      select: {
        id: true,
        userId: true,
        eventId: true,
        method: true,
        pointsEarned: true,
        isLate: true,
        latePenaltyApplied: true,
        badgeActivityId: true,
        badgeBonusPoints: true,
        isFinalized: true,
        scannedAt: true,
        badgeActivity: { select: { label: true } },
      },
    })
  },

  createAttendance(data: {
    userId: string
    eventId: string
    method: "qr" | "manual"
    pointsEarned: number
    isLate?: boolean
    latePenaltyApplied?: number
    badgeActivityId?: string | null
    badgeBonusPoints?: number
    isFinalized?: boolean
  }) {
    return prisma.attendance.create({
      data: {
        userId: data.userId,
        eventId: data.eventId,
        method: data.method,
        pointsEarned: data.pointsEarned,
        isLate: data.isLate ?? false,
        latePenaltyApplied: data.latePenaltyApplied ?? 0,
        badgeActivityId: data.badgeActivityId || null,
        badgeBonusPoints: data.badgeBonusPoints ?? 0,
        isFinalized: data.isFinalized ?? false,
      },
      include: {
        badgeActivity: { select: { label: true } },
      },
    })
  },

  updateAttendance(
    id: string,
    data: {
      badgeActivityId?: string | null
      badgeBonusPoints?: number
      isLate?: boolean
      latePenaltyApplied?: number
      pointsEarned?: number
    }
  ) {
    return prisma.attendance.update({
      where: { id },
      data: {
        ...(data.badgeBonusPoints !== undefined ? { badgeBonusPoints: data.badgeBonusPoints } : {}),
        ...(data.isLate !== undefined ? { isLate: data.isLate } : {}),
        ...(data.latePenaltyApplied !== undefined ? { latePenaltyApplied: data.latePenaltyApplied } : {}),
        ...(data.pointsEarned !== undefined ? { pointsEarned: data.pointsEarned } : {}),
        badgeActivity:
          data.badgeActivityId !== undefined
            ? data.badgeActivityId
              ? { connect: { id: data.badgeActivityId } }
              : { disconnect: true }
            : undefined,
      },
      include: {
        badgeActivity: { select: { label: true, bonusPoints: true } },
      },
    })
  },

  findEventAttendances(
    eventId: string,
    skipOrOptions:
      | number
      | { skip?: number; cursorId?: string; where?: Prisma.AttendanceWhereInput } = 0,
    take = 100
  ) {
    const opts =
      typeof skipOrOptions === "number"
        ? { skip: skipOrOptions }
        : skipOrOptions
    return prisma.attendance.findMany({
      where: { eventId, ...(opts.where || {}) },
      include: {
        user: {
          select: {
            id: true,
            userNumber: true,
            profile: {
              select: {
                name: true,
              },
            },
          },
        },
        badgeActivity: {
          select: {
            id: true,
            code: true,
            label: true,
            bonusPoints: true,
          },
        },
      },
      orderBy: [{ scannedAt: "desc" }, { id: "desc" }],
      ...(opts.cursorId
        ? { cursor: { id: opts.cursorId }, skip: 1 }
        : { skip: opts.skip ?? 0 }),
      take,
    })
  },

  countEventAttendances(eventId: string, extraWhere?: Prisma.AttendanceWhereInput) {
    return prisma.attendance.count({ where: { eventId, ...(extraWhere || {}) } })
  },

  async getEventAttendanceSummary(eventId: string) {
    const [total, qrCount, manualCount, lateCount] = await Promise.all([
      prisma.attendance.count({ where: { eventId } }),
      prisma.attendance.count({ where: { eventId, method: "qr" } }),
      prisma.attendance.count({ where: { eventId, method: "manual" } }),
      prisma.attendance.count({ where: { eventId, isLate: true } }),
    ])
    return {
      total_attended: total,
      qr_count: qrCount,
      manual_count: manualCount,
      late_count: lateCount,
    }
  },

  createEvent(data: Prisma.EventCreateInput) {
    return prisma.event.create({
      data,
      include: { type: true },
    })
  },

  updateEvent(id: string, data: Prisma.EventUpdateInput) {
    return prisma.event.update({
      where: { id },
      data,
      include: { type: true },
    })
  },

  deleteEvent(id: string) {
    return prisma.event.delete({
      where: { id },
    })
  },

  deleteAttendance(eventId: string, userId: string) {
    return prisma.attendance.delete({
      where: {
        userId_eventId: {
          userId,
          eventId,
        },
      },
    })
  },

  findEventTypeById(id: string) {
    return prisma.eventType.findUnique({ where: { id } })
  },

  findBadgeActivityById(id: string) {
    return prisma.badgeActivity.findUnique({ where: { id } })
  },

  findExpiredActiveEvents(beforeDate: Date) {
    return prisma.event.findMany({
      where: {
        status: "active",
        eventDate: { lt: beforeDate },
      },
      select: {
        id: true,
        eventDate: true,
      },
      take: 200,
    })
  },
}
const serviceRoleId = z.string().min(1).max(128)
const correctionReason = z.string().trim().min(1, "A correction reason is required").max(500)
export const BatchServiceRolesSchema = z.object({
  changes: z.array(z.object({
    user_id: serviceRoleId,
    previous_badge_activity_id: serviceRoleId.nullable(),
    badge_activity_id: serviceRoleId.nullable(),
  }).strict()).min(1).max(250),
  correction: z.union([
    z.object({ reason: correctionReason, preview: z.literal(true) }).strict(),
    z.object({
      reason: correctionReason,
      request_id: z.string().uuid(),
      expected_deltas: z.array(z.number().int().min(-150).max(150)).max(250),
    }).strict(),
  ]).optional(),
}).strict().superRefine(({ changes, correction }, ctx) => {
  if (new Set(changes.map((change) => change.user_id)).size !== changes.length ||
    changes.some((change) => change.badge_activity_id === change.previous_badge_activity_id)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["changes"], message: "Submit one changed role per attendee." })
  }
  if (correction && "request_id" in correction && correction.expected_deltas.length !== changes.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["correction", "expected_deltas"], message: "Preview points for every changed role." })
  }
})
