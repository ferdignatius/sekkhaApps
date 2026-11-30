import { findConfiguredActiveSeason } from "../../lib/seasonPeriods"
import { prisma } from "../../lib/prisma"
import { Prisma } from "@prisma/client"

export const leaderboardModels = {
  findActiveSeason: findConfiguredActiveSeason,

  findScheduledSeason(now: Date) {
    return prisma.season.findFirst({
      where: {
        startDate: { lte: now },
        endDate: { gte: now },
      },
      orderBy: [{ startDate: "desc" }, { updatedAt: "desc" }],
    })
  },

  findPastSeasons(now: Date) {
    return prisma.season.findMany({
      where: {
        OR: [
          { endDate: { lt: now } },
          { isActive: false, startDate: { lte: now } },
        ],
      },
      orderBy: [{ endDate: "desc" }],
      take: 24,
    })
  },

  findSeasonById(id: string) {
    return prisma.season.findUnique({ where: { id } })
  },

  deactivateOtherSeasons(excludeId: string) {
    return prisma.season.updateMany({
      where: { isActive: true, id: { not: excludeId } },
      data: { isActive: false },
    })
  },

  deactivateAllSeasons() {
    return prisma.season.updateMany({
      data: { isActive: false },
    })
  },

  activateSeason(id: string) {
    return prisma.$transaction(async (tx) => {
      await tx.season.updateMany({
        where: { isActive: true, id: { not: id } },
        data: { isActive: false },
      })
      return tx.season.update({
        where: { id },
        data: { isActive: true },
      })
    })
  },

  createSeason(data: Prisma.SeasonCreateInput) {
    return prisma.season.create({ data })
  },

  findLeaderboardUsers() {
    return prisma.user.findMany({
      where: { anonymizedAt: null },
      take: 5000,
      select: {
        id: true,
        username: true,
        role: true,
        profile: {
          select: {
            name: true,
          },
        },
        stats: {
          select: {
            points: true,
            totalAttendances: true,
          },
        },
      },
    })
  },

  findAttendanceCountsByUser(startDate: Date, endDate: Date) {
    return prisma.attendance.groupBy({
      by: ["userId"],
      where: {
        scannedAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      _count: { _all: true },
    })
  },

  countTotalAttendances(startDate: Date, endDate: Date) {
    return prisma.attendance.count({
      where: {
        scannedAt: {
          gte: startDate,
          lte: endDate,
        },
      },
    })
  },

  async findPointTotalsByUser(startDate: Date, endDate: Date) {
    const range = { gte: startDate, lte: endDate }
    const groupTotals = (where: Prisma.PointTransactionWhereInput) =>
      prisma.pointTransaction.groupBy({ by: ["userId"], where, _sum: { amount: true } })

    try {
      return await groupTotals({
        OR: [{ effectiveAt: range }, { effectiveAt: null, createdAt: range }],
      })
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2022" ||
        !/\beffective_at\b/i.test(String(error.meta?.column ?? ""))
      ) {
        throw error
      }
      // ponytail: Before the correction migration, all transactions use their creation date.
      return groupTotals({ createdAt: range })
    }
  },
}
