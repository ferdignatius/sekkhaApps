import type { Season } from "@prisma/client"
import { prisma } from "./prisma"

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000

function wibMonthStart(year: number, month: number): Date {
  return new Date(Date.UTC(year, month, 1) - WIB_OFFSET_MS)
}

export function semesterBounds(now: Date) {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS)
  const year = wib.getUTCFullYear()
  const sem = wib.getUTCMonth() < 6 ? 1 : 2
  const start = wibMonthStart(year, sem === 1 ? 0 : 6)
  const end = new Date(wibMonthStart(year, sem === 1 ? 6 : 12).getTime() - 1)
  return { year, sem, start, end }
}

export function findConfiguredActiveSeason() {
  return prisma.season.findFirst({
    where: { isActive: true },
    orderBy: [{ updatedAt: "desc" }, { startDate: "desc" }],
  })
}

export interface LeaderboardPeriod {
  id: string
  key: "custom" | "semester" | "annual"
  name: string
  code?: string | null
  start_date: string
  end_date: string
  days_left: number
  target_attendance: number
  is_active: boolean
  is_custom: boolean
  is_archived?: boolean
  description?: string | null
}

export function activeSeasonPeriods(now: Date, activeCustom: Season | null) {
  const { year, sem, start: semStart, end: semEnd } = semesterBounds(now)
  const semDaysLeft = Math.max(
    0,
    Math.ceil((semEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  )

  const annualStart = wibMonthStart(year, 0)
  const annualEnd = new Date(wibMonthStart(year + 1, 0).getTime() - 1)
  const annualDaysLeft = Math.max(
    0,
    Math.ceil((annualEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  )

  const isCustomOngoing = activeCustom ? activeCustom.endDate >= now : false
  const isCustomReal =
    activeCustom &&
    isCustomOngoing &&
    activeCustom.startDate <= now &&
    !activeCustom.code?.startsWith(`S${year}-SEM`) &&
    !activeCustom.code?.startsWith(`S${year}-ANNUAL`)

  const periods: LeaderboardPeriod[] = []

  if (activeCustom && isCustomReal) {
    const customDaysLeft = Math.max(
      0,
      Math.ceil((activeCustom.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    )
    periods.push({
      id: activeCustom.id,
      key: "custom",
      name: activeCustom.name,
      code: activeCustom.code,
      start_date: activeCustom.startDate.toISOString(),
      end_date: activeCustom.endDate.toISOString(),
      days_left: customDaysLeft,
      target_attendance: activeCustom.targetAttendance,
      is_active: true,
      is_custom: true,
      description: activeCustom.description,
    })
  }

  periods.push({
    id: `sem-${year}-${sem}`,
    key: "semester",
    name: `Semester ${sem} · ${year}`,
    code: `S${year}-SEM${sem}`,
    start_date: semStart.toISOString(),
    end_date: semEnd.toISOString(),
    days_left: semDaysLeft,
    target_attendance: 500,
    is_active: periods.length === 0,
    is_custom: false,
    description: `Auto-active semester period (${sem === 1 ? "1 Jan - 30 Jun" : "1 Jul - 31 Dec"})`,
  })

  periods.push({
    id: `annual-${year}`,
    key: "annual",
    name: `Annual · ${year}`,
    code: `S${year}-ANNUAL`,
    start_date: annualStart.toISOString(),
    end_date: annualEnd.toISOString(),
    days_left: annualDaysLeft,
    target_attendance: 1000,
    is_active: false,
    is_custom: false,
    description: `Auto-active full year evaluation period (${year})`,
  })

  return { periods, activeCustom: isCustomReal ? activeCustom : null }
}
