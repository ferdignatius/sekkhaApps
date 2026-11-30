import { SparklesIcon, UsersIcon } from "lucide-react"

export interface CommunityGoalWidgetProps {
  current: number
  target: number
  label: string
  seasonTargetOverride?: number
}

/**
 * Desktop sidebar Community Goal card (mobile renders the slim strip inside LeaderboardHeader).
 */
export function CommunityGoalWidget({
  current,
  target,
  label,
}: CommunityGoalWidgetProps) {
  const effectiveTarget = target || 500
  const pct = Math.min(100, Math.round(((current || 0) / effectiveTarget) * 100))
  const displayTitle =
    label && label.toLowerCase().includes("absensi")
      ? "Vihara Community Attendance Target"
      : label || "Vihara Community Attendance Target"

  return (
    <aside className="hidden space-y-4 md:col-span-4 md:block">
      <div className="space-y-3 rounded-xl border border-hairline bg-canvas p-4 shadow-2xs sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-sm border border-hairline bg-surface-soft text-ink">
              <UsersIcon className="size-4" aria-hidden="true" />
            </div>
            <h3 className="text-xs font-bold text-ink">{displayTitle}</h3>
          </div>
          <span className="rounded-xs border border-hairline bg-surface-soft px-2 py-0.5 text-xs font-extrabold tabular-nums text-ink">
            {pct}%
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums text-text-muted">
            <span>Achieved: {current}</span>
            <span>Target: {effectiveTarget} Check-Ins</span>
          </div>
          <div
            role="progressbar"
            aria-label="Community attendance progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2.5 w-full overflow-hidden rounded-full border border-hairline bg-surface-card"
          >
            <div
              className="h-full rounded-full bg-ink shadow-xs transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-md border border-hairline bg-surface-soft p-3 text-xs font-medium text-text-muted">
          <SparklesIcon
            className="mt-0.5 size-4 shrink-0 text-clay-ochre"
            aria-hidden="true"
          />
          <span>
            Work together to achieve our community attendance target this season.
          </span>
        </div>
      </div>
    </aside>
  )
}
