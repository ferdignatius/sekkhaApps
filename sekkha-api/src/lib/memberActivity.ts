import { prisma } from "./prisma"
import { activeSeasonPeriods } from "./seasonPeriods"

export async function getMemberServiceRoles(userId: string, now = new Date()) {
  const { periods: [semester, annual] } = activeSeasonPeriods(now, null)
  const [activeBadges, attendances] = await Promise.all([
    prisma.badgeActivity.findMany({
      where: { isActive: true },
      select: { id: true, label: true },
    }),
    prisma.attendance.findMany({
      where: {
        userId,
        isFinalized: true,
        badgeActivityId: { not: null },
        event: {
          status: "closed",
          eventDate: { gte: new Date(annual.start_date), lte: new Date(annual.end_date) },
        },
      },
      select: {
        event: { select: { eventDate: true } },
        badgeActivity: { select: { id: true, label: true } },
      },
    }),
  ])
  return [annual, semester].map(({ id, key, name, start_date, end_date }) => {
    const start = new Date(start_date)
    const end = new Date(end_date)
    const counts = new Map<string, { id: string; label: string; count: number }>(
      activeBadges.map((badge) => [badge.id, { ...badge, count: 0 }])
    )
    for (const { event, badgeActivity } of attendances) {
      if (!badgeActivity || event.eventDate < start || event.eventDate > end) continue
      const current = counts.get(badgeActivity.id)
      if (current) current.count++
      else counts.set(badgeActivity.id, { ...badgeActivity, count: 1 })
    }
    return {
      id, key, name, start_date, end_date,
      roles: [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "en")),
    }
  })
}

export async function getMemberPointTransactions(userId: string, limit: number = 15, cursor?: string) {
  const safeLimit = Math.min(Math.max(limit, 1), 50)
  const raw = await prisma.pointTransaction.findMany({
    where: { userId },
    select: { id: true, amount: true, type: true, description: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    take: safeLimit + 1,
  })
  const hasMore = raw.length > safeLimit
  const pageRows = hasMore ? raw.slice(0, safeLimit) : raw
  const stats = cursor ? null : await prisma.userStats.findUnique({ where: { userId } })
  let currentBalance = stats?.points ?? 0

  const items = pageRows.map((pt) => {
    const balance = cursor ? undefined : currentBalance
    if (!cursor) {
      currentBalance -= pt.amount
    }
    return {
      id: pt.id,
      points: pt.amount,
      points_delta: pt.amount,
      type: pt.type,
      description: pt.description || "",
      ...(balance !== undefined ? { running_balance: balance } : {}),
      created_at: new Date(pt.createdAt).toISOString(),
    }
  })
  const nextCursor =
    hasMore && items.length > 0 ? items[items.length - 1].id : null
  return { items, has_more: hasMore, next_cursor: nextCursor }
}
