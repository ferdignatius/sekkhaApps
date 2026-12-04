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
  annual: { label: "This Year", color: "var(--color-clay-ochre)" },
  semester: { label: "This Semester", color: "var(--color-clay-teal)" },
} satisfies ChartConfig

const periodOptions = [
  { value: "annual", label: chartConfig.annual.label },
  { value: "semester", label: chartConfig.semester.label },
] satisfies { value: PeriodKey; label: string }[]

export function ServiceRolesCard({
  endpoint = "/users/me/service-roles",
}: { endpoint?: string }) {
  return <ServiceRolesContent key={endpoint} endpoint={endpoint} />
}

function ServiceRolesContent({ endpoint }: { endpoint: string }) {
  const [periods, setPeriods] = useState<ServiceRolePeriod[]>([])
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api
      .get<ServiceRolePeriod[]>(endpoint, {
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
  }, [endpoint, attempt])

  const annualPeriod = periods.find(({ key }) => key === "annual")
  const semesterPeriod = periods.find(({ key }) => key === "semester")
  const semesterCounts = new Map(
    semesterPeriod?.roles.map(({ id, count }) => [id, count])
  )
  const rawRadarData =
    annualPeriod?.roles.slice(0, 5).map(({ id, label, count }) => ({
      id,
      label,
      annualRaw: count,
      semesterRaw: semesterCounts.get(id) ?? 0,
    })) ?? []
  const hasFewRoles = rawRadarData.length < 3
  const maxCount = Math.max(
    1,
    ...rawRadarData.map(({ annualRaw, semesterRaw }) =>
      Math.max(annualRaw, semesterRaw)
    )
  )
  const radarData = rawRadarData.map((item) => ({
    ...item,
    annual: Math.round((item.annualRaw / maxCount) * 100),
    semester: Math.round((item.semesterRaw / maxCount) * 100),
  }))

  return (
    <Card variant="outlined" className="space-y-1.5 p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-ink">Service Roles</h2>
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
      ) : annualPeriod ? (
        <>
          {hasFewRoles && radarData.length > 0 && (
            <div className="space-y-2">
              <ul
                aria-label="Role counts by period"
                className="divide-y divide-hairline"
              >
                {radarData.map(({ id, label, annualRaw, semesterRaw }) => (
                  <li key={id} className="space-y-2 py-2">
                    <p className="text-base font-medium break-words text-ink">
                      {label}
                    </p>
                    {periodOptions.map(({ value, label: periodLabel }) => {
                      const count = value === "annual" ? annualRaw : semesterRaw
                      return (
                        <div
                          key={value}
                          className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-2 text-sm text-muted-foreground"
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
            </div>
          )}
          {!hasFewRoles && (
            <figure className="min-w-0 space-y-1.5">
              <ChartContainer
                config={chartConfig}
                className="mx-auto aspect-auto h-56 w-full sm:h-64"
              >
                <RadarChart
                  data={radarData}
                  cx="50%"
                  cy={radarData.length === 3 ? "56%" : "50%"}
                  outerRadius="82%"
                  margin={{
                    top: 8,
                    bottom: 0,
                    left: 24,
                    right: 24,
                  }}
                >
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        indicator="line"
                        className="rounded-xl border-hairline bg-canvas text-ink shadow-md"
                        labelFormatter={(_, items) => items[0]?.payload?.label}
                        formatter={(_value, name, item) => {
                          const raw =
                            name === "annual"
                              ? item?.payload?.annualRaw
                              : item?.payload?.semesterRaw
                          return (
                            <span className="flex w-full items-center justify-between gap-4 text-sm">
                              <span className="text-text-muted">
                                {name === "annual"
                                  ? chartConfig.annual.label
                                  : chartConfig.semester.label}
                              </span>
                              <span className="font-semibold text-ink tabular-nums">
                                {raw ?? 0}×
                              </span>
                            </span>
                          )
                        }}
                      />
                    }
                  />
                  <PolarAngleAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: "var(--color-ink)" }}
                    tickFormatter={(label: string) =>
                      label.length > 10 ? `${label.slice(0, 9)}…` : label
                    }
                  />
                  <PolarRadiusAxis
                    domain={[0, 100]}
                    tick={false}
                    axisLine={false}
                  />
                  <PolarGrid stroke="var(--color-hairline)" />
                  <Radar
                    dataKey="annual"
                    fill="var(--color-annual)"
                    fillOpacity={0.55}
                    stroke="var(--color-annual)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "var(--color-annual)", strokeWidth: 0 }}
                    isAnimationActive={false}
                  />
                  <Radar
                    dataKey="semester"
                    fill="var(--color-semester)"
                    fillOpacity={0.35}
                    stroke="var(--color-semester)"
                    strokeWidth={2}
                    dot={{
                      r: 3,
                      fill: "var(--color-semester)",
                      strokeWidth: 0,
                    }}
                    isAnimationActive={false}
                  />
                </RadarChart>
              </ChartContainer>
              <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm font-medium text-ink">
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-xs bg-clay-ochre"
                  />
                  {chartConfig.annual.label}
                </span>
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-xs bg-clay-teal"
                  />
                  {chartConfig.semester.label}
                </span>
              </div>
            </figure>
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
