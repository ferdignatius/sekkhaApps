import { prisma } from "../../lib/prisma"

export const homeModels = {
  findProfile(userId: string) {
    return prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        role: true,
        userNumber: true,
        profile: {
          select: { name: true },
        },
        stats: {
          select: {
            points: true,
          },
        },
      },
    })
  },

  findActiveSeason() {
    return prisma.season.findFirst({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        code: true,
        startDate: true,
        endDate: true,
        targetAttendance: true,
        description: true,
      },
      orderBy: [{ updatedAt: "desc" }, { startDate: "desc" }],
    })
  },
}
