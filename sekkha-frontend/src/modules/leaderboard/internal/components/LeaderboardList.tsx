import { useMemo, useState } from "react"
import { ChevronDownIcon } from "lucide-react"
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/components/ui/avatar"
import type { LeaderboardEntry } from "../types"
import { formatDisplayHandle } from "./LeaderboardPodium"

const MAX_GROUP_AVATARS = 3

export function getCompetitionHint(
  entry: LeaderboardEntry,
  allEntries: LeaderboardEntry[],
  metricUnit: string
): string | null {
  if (!entry || !allEntries || allEntries.length === 0) return null
  const idx = allEntries.findIndex((e) => e && e.user_id === entry.user_id)
  if (idx <= 0) return null
  const above = allEntries[idx - 1]
  if (
    !above ||
    typeof above.value !== "number" ||
    typeof entry.value !== "number"
  ) {
    return null
  }
  const diff = above.value - entry.value
  if (diff <= 0) return null
  const aboveUser = above.username
    ? `@${above.username}`
    : above.name
      ? formatDisplayHandle(null, above.name)
      : "the rank above"
  return `${diff.toLocaleString("en-US")} more ${metricUnit} to tie ${aboveUser}`
}

function formatLeaderboardRoleLabel(role?: string | null): string {
  if (!role) return "Member"
  const r = role.toLowerCase()
  if (r === "admin") return "Admin"
  if (r === "pengurus" || r === "organizer") return "Organizer"
  if (r === "aktivis" || r === "activist") return "Activist"
  return "Member"
}

function LeaderboardRow({
  entry,
  isMe,
  metricUnit,
  allEntries,
}: {
  entry: LeaderboardEntry
  isMe: boolean
  metricUnit: string
  allEntries: LeaderboardEntry[]
}) {
  const hint = isMe ? getCompetitionHint(entry, allEntries, metricUnit) : null
  const hasNoPoints = entry.value === 0 && metricUnit === "points"
  const displayName = formatDisplayHandle(entry.username, entry.name)
  const roleCaption = formatLeaderboardRoleLabel(entry.role)

  return (
    <li
      id={isMe ? "leaderboard-my-row" : undefined}
      className={`flex min-h-[60px] items-center gap-3 rounded-lg border px-3.5 py-3 transition-colors sm:px-4 ${
        isMe
          ? "border-clay-ochre bg-surface-soft ring-1 ring-clay-ochre/25"
          : "border-hairline bg-canvas hover:bg-surface-soft/70"
      }`}
    >
      <span
        className={`w-12 shrink-0 text-center text-xs font-extrabold ${
          isMe ? "text-ink" : "text-text-muted"
        }`}
      >
        {entry.rank > 0 && entry.value > 0 ? `#${entry.rank}` : "No rank"}
      </span>

      <div
        className={`flex size-9 shrink-0 items-center justify-center rounded-sm text-xs font-bold uppercase sm:size-10 ${
          isMe
            ? "bg-ink text-clay-ochre"
            : "border border-hairline bg-surface-soft text-ink"
        }`}
        aria-hidden="true"
      >
        {entry.initials}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="truncate text-xs font-bold text-ink sm:text-sm">
            {displayName}
          </p>
          {isMe && (
            <span
              data-testid="self-you-badge"
              className="shrink-0 rounded-full bg-clay-ochre px-2 py-0.5 text-[9px] font-extrabold text-ink uppercase"
            >
              You
            </span>
          )}
        </div>

        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-tight">
          <span className="font-medium text-text-muted">{roleCaption}</span>
          {hint && (
            <span className="truncate font-semibold text-clay-teal">
              · {hint}
            </span>
          )}
        </div>
      </div>

      <div className="shrink-0 text-right">
        <span className="text-xs font-extrabold text-ink sm:text-sm">
          {hasNoPoints ? "No points" : entry.value.toLocaleString("en-US")}
        </span>
        {!hasNoPoints && (
          <span className="block text-[10px] font-medium text-text-muted capitalize">
            {metricUnit}
          </span>
        )}
      </div>
    </li>
  )
}

function GroupedLeaderboardRow({
  entries,
  myId,
  metricUnit,
  allEntries,
}: {
  entries: LeaderboardEntry[]
  myId?: string
  metricUnit: string
  allEntries: LeaderboardEntry[]
}) {
  const [expanded, setExpanded] = useState(false)
  const myEntry = myId ? entries.find((e) => e.user_id === myId) : undefined
  const hasMe = Boolean(myEntry)
  const ordered = myId
    ? [
        ...entries.filter((e) => e.user_id === myId),
        ...entries.filter((e) => e.user_id !== myId),
      ]
    : entries
  const first = ordered[0]
  const visible = ordered.slice(0, MAX_GROUP_AVATARS)
  const overflowCount = Math.max(0, ordered.length - visible.length)
  const hint = myEntry ? getCompetitionHint(myEntry, allEntries, metricUnit) : null
  const hasNoPoints = first.value === 0 && metricUnit === "points"

  return (
    <li
      id={hasMe ? "leaderboard-my-row" : undefined}
      className={`overflow-hidden rounded-lg border transition-colors ${
        hasMe
          ? "border-clay-ochre bg-surface-soft ring-1 ring-clay-ochre/25"
          : "border-hairline bg-canvas"
      }`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-surface-soft/70 sm:px-4"
      >
        <span
          className={`w-12 shrink-0 text-center text-xs font-extrabold ${
            hasMe ? "text-ink" : "text-text-muted"
          }`}
        >
          {first.rank > 0 && first.value > 0 ? `#${first.rank}` : "No rank"}
        </span>

        <AvatarGroup className="shrink-0">
          {visible.map((entry) => {
            const isMe = entry.user_id === myId
            const photo = entry.avatar_url || entry.photo_url
            return (
              <Avatar key={entry.user_id} className="size-8 sm:size-9">
                {photo && <AvatarImage src={photo} alt="" />}
                <AvatarFallback
                  className={`text-[10px] font-bold uppercase ${
                    isMe
                      ? "bg-ink text-clay-ochre"
                      : "border border-hairline bg-surface-soft text-ink"
                  }`}
                >
                  {entry.initials}
                </AvatarFallback>
              </Avatar>
            )
          })}
          {overflowCount > 0 && (
            <AvatarGroupCount className="size-8 border border-hairline bg-surface-card text-[10px] font-bold text-ink sm:size-9">
              +{overflowCount}
            </AvatarGroupCount>
          )}
        </AvatarGroup>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-xs font-bold text-ink sm:text-sm">
              {formatDisplayHandle(first.username, first.name)} &amp;{" "}
              {ordered.length - 1}{" "}
              {ordered.length - 1 === 1 ? "other" : "others"}
            </p>
            {hasMe && (
              <span
                data-testid="self-you-badge"
                className="shrink-0 rounded-full bg-clay-ochre px-2 py-0.5 text-[9px] font-extrabold text-ink uppercase"
              >
                You
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-tight">
            <span className="inline-flex items-center gap-1 font-medium text-text-muted">
              <span>{ordered.length} tied</span>
              <ChevronDownIcon
                className={`size-3 transition-transform ${
                  expanded ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
            {hint && (
              <span className="truncate font-semibold text-clay-teal">
                · {hint}
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <span className="text-xs font-extrabold text-ink sm:text-sm">
            {hasNoPoints ? "No points" : first.value.toLocaleString("en-US")}
          </span>
          {!hasNoPoints && (
            <span className="block text-[10px] font-medium text-text-muted capitalize">
              {metricUnit}
            </span>
          )}
        </div>
      </button>

      {expanded && (
        <ul
          aria-label={`Rank ${first.rank} tied members`}
          className="divide-y divide-hairline border-t border-hairline bg-surface-soft/40"
        >
          {ordered.map((entry) => {
            const isMe = entry.user_id === myId
            return (
              <li
                key={entry.user_id}
                className="flex items-center justify-between gap-2 px-4 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-semibold text-ink">
                    {formatDisplayHandle(entry.username, entry.name)}
                  </span>
                  {isMe && (
                    <span className="rounded-full bg-clay-ochre px-1.5 py-px text-[9px] font-extrabold text-ink uppercase">
                      You
                    </span>
                  )}
                </div>
                <span className="shrink-0 text-[11px] text-text-muted">
                  {formatLeaderboardRoleLabel(entry.role)}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}

export interface LeaderboardListProps {
  rest: LeaderboardEntry[]
  allEntries: LeaderboardEntry[]
  outsideTop10Entry: LeaderboardEntry | null
  myId?: string
  metricUnit: string
}

/**
 * Shows participants after the podium, followed by the highlighted personal row
 * when the viewer is outside the displayed participants.
 * Roles are shown as subtle muted text so the gold `YOU` badge has zero visual ambiguity.
 */
export function LeaderboardList({
  rest,
  allEntries,
  outsideTop10Entry,
  myId,
  metricUnit,
}: LeaderboardListProps) {
  const groupedRest = useMemo(() => {
    const groups = new Map<number, LeaderboardEntry[]>()
    for (const entry of rest) {
      const list = groups.get(entry.rank)
      if (list) list.push(entry)
      else groups.set(entry.rank, [entry])
    }
    return [...groups.values()]
  }, [rest])

  if (rest.length === 0 && !outsideTop10Entry) return null

  return (
    <div className="space-y-3">
      {rest.length > 0 && (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-[11px] font-bold tracking-wider text-text-muted uppercase">
              Rankings
            </p>
          </div>

          <ul role="list" className="space-y-2.5">
            {groupedRest.map((group) =>
              group.length === 1 ? (
                <LeaderboardRow
                  key={group[0].user_id}
                  entry={group[0]}
                  isMe={group[0].user_id === myId}
                  metricUnit={metricUnit}
                  allEntries={allEntries}
                />
              ) : (
                <GroupedLeaderboardRow
                  key={`rank-group-${group[0].rank}`}
                  entries={group}
                  myId={myId}
                  metricUnit={metricUnit}
                  allEntries={allEntries}
                />
              )
            )}
          </ul>
        </>
      )}

      {outsideTop10Entry && (
        <div
          role="region"
          aria-label="Your ranking outside Top 10"
          className="space-y-2.5 pt-1"
        >
          <div
            className="flex items-center justify-center py-0.5 select-none"
            aria-hidden="true"
          >
            <div className="flex items-center gap-1.5 rounded-full border border-hairline bg-surface-soft px-3 py-1">
              <span className="size-1 rounded-full bg-text-muted" />
              <span className="size-1 rounded-full bg-text-muted" />
              <span className="size-1 rounded-full bg-text-muted" />
            </div>
          </div>

          <ul role="list">
            <LeaderboardRow
              key={`outside-${outsideTop10Entry.user_id}`}
              entry={outsideTop10Entry}
              isMe={true}
              metricUnit={metricUnit}
              allEntries={allEntries}
            />
          </ul>
        </div>
      )}
    </div>
  )
}
