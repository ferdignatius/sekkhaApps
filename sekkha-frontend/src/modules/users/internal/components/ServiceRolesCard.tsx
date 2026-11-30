import { useEffect, useState } from "react"
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
} from "recharts"
import { Button } from "@/components/base/Button"
import { Card } from "@/components/base/Card"
import { Select } from "@/components/base/Select"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import type { ChartConfig } from "@/components/ui/chart"
import { api } from "@/lib/api"

type PeriodKey = "annual" | "semester"

type ServiceRolePeriod = {
  key: PeriodKey
  start_date: string
  end_date: string
  roles: { id: string; label: string; count: number }[]
}

const chartConfig = {
  annual: { label: "This Year", color: "var(--chart-1)" },
  semester: { label: "This Semester", color: "var(--chart-2)" },
} satisfies ChartConfig

const periodOptions = [
  { value: "annual", label: chartConfig.annual.label },
  { value: "semester", label: chartConfig.semester.label },
] satisfies { value: PeriodKey; label: string }[]

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "Asia/Jakarta",
})

export function ServiceRolesCard() {
  const [periods, setPeriods] = useState<ServiceRolePeriod[]>([])
  const [periodKey, setPeriodKey] = useState<PeriodKey>("annual")
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api
      .get<ServiceRolePeriod[]>("/users/me/service-roles", {
        signal: controller.signal,
        noCache: true,
      })
      .then((data) => {
        if (
          !Array.isArray(data) ||
          !data.some(({ key }) => key === "annual") ||
          !data.some(({ key }) => key === "semester")
        )
          throw new Error("Invalid service role periods")
        if (!controller.signal.aborted) setPeriods(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [attempt])

  const annualPeriod = periods.find(({ key }) => key === "annual")
  const semesterPeriod = periods.find(({ key }) => key === "semester")
  const period = periodKey === "annual" ? annualPeriod : semesterPeriod
  const roles = period?.roles ?? []
  const semesterCounts = new Map(
    semesterPeriod?.roles.map(({ id, count }) => [id, count])
  )
  const radarData =
    annualPeriod?.roles.slice(0, 5).map(({ id, label, count }) => ({
      id,
      label,
      annual: count,
      semester: semesterCounts.get(id) ?? 0,
    })) ?? []
  const hasFewRoles = radarData.length < 3
  const maxCount = Math.max(1, ...radarData.map(({ annual }) => annual))

  return (
    <Card variant="outlined" className="space-y-3 p-4 sm:p-5">
      <h3 className="text-lg font-semibold text-ink">Service Roles</h3>
      {error ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-muted-foreground">
            Could not load service roles.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setError(false)
              setAttempt((value) => value + 1)
            }}
          >
            Try again
          </Button>
        </div>
      ) : period && annualPeriod ? (
        <>
          {hasFewRoles && radarData.length > 0 && (
            <div className="space-y-2">
              <ul
                aria-label="Role counts by period"
                className="divide-y divide-hairline"
              >
                {radarData.map(({ id, label, annual, semester }) => (
                  <li key={id} className="space-y-2 py-2">
                    <p className="text-sm font-medium break-words text-ink">
                      {label}
                    </p>
                    {periodOptions.map(({ value, label: periodLabel }) => {
                      const count = value === "annual" ? annual : semester
                      return (
                        <div
                          key={value}
                          className="grid grid-cols-[7rem_minmax(0,1fr)_auto] items-center gap-2 text-xs text-muted-foreground"
                        >
                          <span>{periodLabel}</span>
                          <div
                            aria-hidden="true"
                            className="h-1.5 overflow-hidden rounded-full bg-surface-strong"
                          >
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${(count / maxCount) * 100}%`,
                                backgroundColor: chartConfig[value].color,
                              }}
                            />
                          </div>
                          <span className="min-w-7 text-right font-semibold text-ink tabular-nums">
                            {count}×
                          </span>
                        </div>
                      )
                    })}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                This Year includes This Semester
              </p>
            </div>
          )}
          {!hasFewRoles && (
            <figure className="min-w-0 space-y-2">
              <ChartContainer
                config={chartConfig}
                className="mx-auto aspect-auto h-52 w-full max-w-sm sm:h-60"
              >
                <RadarChart
                  data={radarData}
                  outerRadius="56%"
                  margin={{ top: 8, right: 8, bottom: 8, left: 8 }}
                >
                  <PolarGrid />
                  <PolarAngleAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickFormatter={(label: string) =>
                      label.length > 10 ? `${label.slice(0, 9)}…` : label
                    }
                  />
                  <PolarRadiusAxis
                    angle={90}
                    domain={[0, Math.max(4, maxCount)]}
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                  />
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        labelFormatter={(_, items) => items[0]?.payload?.label}
                      />
                    }
                  />
                  <Radar
                    dataKey="annual"
                    fill="var(--color-annual)"
                    fillOpacity={0.16}
                    stroke="var(--color-annual)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Radar
                    dataKey="semester"
                    fill="none"
                    stroke="var(--color-semester)"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    isAnimationActive={false}
                  />
                </RadarChart>
              </ChartContainer>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="w-4 border-t-2 border-(--chart-1)"
                  />
                  {chartConfig.annual.label}
                </span>
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="w-4 border-t-2 border-dashed border-(--chart-2)"
                  />
                  {chartConfig.semester.label}
                </span>
              </div>
              <figcaption className="text-center text-xs text-muted-foreground">
                This Year includes This Semester
              </figcaption>
            </figure>
          )}
          {!hasFewRoles && (
            <>
              <Select
                label="Ranking period"
                value={periodKey}
                options={periodOptions}
                onChange={(key) => {
                  setPeriodKey(key === "semester" ? "semester" : "annual")
                  setExpanded(false)
                }}
                className="min-h-11"
              />
              <p className="text-sm text-muted-foreground">
                {dateFormat.formatRange(
                  new Date(period.start_date),
                  new Date(period.end_date)
                )}
              </p>
              {roles.length ? (
                <ul
                  aria-label="Service role rankings"
                  className="divide-y divide-hairline"
                >
                  {(expanded ? roles : roles.slice(0, 3)).map(
                    ({ id, label, count }) => (
                      <li
                        key={id}
                        className="flex justify-between gap-3 py-2 text-sm"
                      >
                        <span className="min-w-0 font-medium break-words text-ink">
                          {label}
                        </span>
                        <span className="shrink-0 text-muted-foreground tabular-nums">
                          {count}×
                        </span>
                      </li>
                    )
                  )}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No service roles yet for this period
                </p>
              )}
              {roles.length > 3 && (
                <Button
                  variant="ghost"
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? "Show less" : "View all"}
                </Button>
              )}
            </>
          )}
          {radarData.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No service roles yet this year
            </p>
          )}
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading service roles…
        </p>
      )}
    </Card>
  )
}
