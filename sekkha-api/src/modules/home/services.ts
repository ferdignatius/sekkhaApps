import { cached, CacheKeys } from "../../lib/cache"
import { homeModels } from "./models"

export const homeServices = {
  async getDashboard(userId: string, role: string) {
    const result = await cached(CacheKeys.home(userId, role), 5, async () => {
      const now = new Date()
      const [profile, activeSeason] = await Promise.all([
        homeModels.findProfile(userId),
        homeModels.findActiveSeason(),
      ])

      if (!profile) return null

      const activeCustom = activeSeason && activeSeason.endDate >= now ? activeSeason : null
      const year = now.getFullYear()
      const sem = now.getMonth() < 6 ? 1 : 2
      const semEnd = new Date(year, sem === 1 ? 5 : 11, sem === 1 ? 30 : 31, 23, 59, 59, 999)
      const semStart = new Date(year, sem === 1 ? 0 : 6, 1, 0, 0, 0, 0)
      const semDaysLeft = Math.max(0, Math.ceil((semEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))

      const season = activeCustom
        ? {
            id: activeCustom.id,
            name: activeCustom.name,
            code: activeCustom.code,
            start_date: activeCustom.startDate.toISOString(),
            end_date: activeCustom.endDate.toISOString(),
            target_attendance: activeCustom.targetAttendance,
            days_left: Math.max(
              0,
              Math.ceil((activeCustom.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
            ),
          }
        : {
            id: `sem-${year}-${sem}`,
            name: `Semester ${sem} · ${year}`,
            code: `S${year}-SEM${sem}`,
            start_date: semStart.toISOString(),
            end_date: semEnd.toISOString(),
            target_attendance: 500,
            days_left: semDaysLeft,
          }

      return {
        profile: {
          id: profile.id,
          name: profile.profile?.name || profile.username || "Member",
          avatar_url: null,
          role: profile.role,
          user_number:
            profile.userNumber !== null && profile.userNumber !== undefined
              ? (String(profile.userNumber) as unknown as bigint)
              : profile.userNumber,
          points: profile.stats?.points ?? 0,
        },
        season,
      }
    })

    if (
      result?.profile &&
      result.profile.user_number !== null &&
      result.profile.user_number !== undefined
    ) {
      result.profile.user_number = BigInt(result.profile.user_number)
    }

    return result
  },
}
