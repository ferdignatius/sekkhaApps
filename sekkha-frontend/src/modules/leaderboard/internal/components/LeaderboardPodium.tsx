import { CrownIcon } from "lucide-react"
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/components/ui/avatar"
import type { LeaderboardEntry } from "../types"

const MAX_PODIUM_AVATARS = 3

const PODIUM_CONFIG = {
  1: {
    pillar: "h-20 border-clay-ochre bg-clay-ochre sm:h-36",
    avatar: "bg-clay-ochre text-ink",
  },
  2: {
    pillar: "h-14 border-hairline bg-surface-strong sm:h-26",
    avatar: "bg-surface-strong text-ink",
  },
  3: {
    pillar: "h-10 border-hairline bg-clay-peach sm:h-20",
    avatar: "bg-clay-peach text-ink",
  },
} as const

const PODIUM_ORDER = [2, 1, 3] as const

export function formatDisplayHandle(
  username?: string | null,
  fallbackName?: string | null
): string {
  if (username && username.trim().length > 0) {
    const clean = username.trim()
    return clean.startsWith("@") ? clean : `@${clean}`
  }
  if (fallbackName && fallbackName.trim().length > 0) {
    const clean = fallbackName.trim()
    if (clean.toLowerCase() === "you") return "You"
    return clean.startsWith("@")
      ? clean
      : `@${clean.toLowerCase().replace(/\s+/g, "_")}`
  }
  return "Member"
}

function PodiumAvatar({
  entry,
  large,
  isMe,
  style,
}: {
  entry: LeaderboardEntry
  large: boolean
  isMe: boolean
  style: string
}) {
  const handle = formatDisplayHandle(entry.username, entry.name)
  const photo = entry.avatar_url || entry.photo_url
  return (
    <div className="relative shrink-0">
      <Avatar
        role="img"
        aria-label={isMe ? `${handle}, you` : handle}
        title={handle}
        className={large ? "size-10 sm:size-14" : "size-7 sm:size-9"}
      >
        {photo && <AvatarImage src={photo} alt="" />}
        <AvatarFallback
          aria-hidden="true"
          className={`${large ? "text-sm sm:text-base" : "text-xs"} font-bold ${isMe ? "bg-ink text-clay-ochre ring-2 ring-clay-ochre" : style}`}
        >
          {entry.initials}
        </AvatarFallback>
      </Avatar>
      {isMe && (
        <span
          aria-hidden="true"
          data-testid="self-you-badge"
          className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-canvas bg-clay-ochre px-1.5 py-px text-xs font-extrabold text-ink uppercase"
        >
          You
        </span>
      )}
    </div>
  )
}

export function LeaderboardPodium({
  podium,
  myId,
  metricUnit,
}: {
  podium: LeaderboardEntry[]
  myId?: string
  metricUnit: string
}) {
  const groups = PODIUM_ORDER.map((rank) => ({
    rank,
    entries: podium.filter((entry) => entry.rank === rank),
  })).filter(({ entries }) => entries.length > 0)
  if (groups.length === 0) return null

  return (
    <section
      aria-label="Podium"
      className="rounded-2xl border border-hairline bg-surface-soft px-3 pt-4 sm:px-5 sm:pt-5"
    >
      <ul
        aria-label="Top three leaderboard positions"
        className={`mx-auto flex items-end justify-center gap-2 sm:gap-5 ${groups.length === 1 ? "max-w-xs" : "max-w-md"}`}
      >
        {groups.map(({ rank, entries }) => {
          const [first] = entries
          const groupSize = first.group_size ?? entries.length
          const cfg = PODIUM_CONFIG[rank]
          return (
            <li
              key={rank}
              aria-label={`Rank ${rank}`}
              className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center"
            >
              {rank === 1 && (
                <CrownIcon
                  className="size-5 fill-clay-ochre text-clay-ochre"
                  aria-hidden="true"
                />
              )}
              {entries.length === 1 ? (
                <div className="flex w-full justify-center pb-1">
                  <PodiumAvatar
                    entry={first}
                    large
                    isMe={first.user_id === myId}
                    style={cfg.avatar}
                  />
                </div>
              ) : (
                (() => {
                  const ordered = myId
                    ? [
                        ...entries.filter((e) => e.user_id === myId),
                        ...entries.filter((e) => e.user_id !== myId),
                      ]
                    : entries
                  const visible = ordered.slice(0, MAX_PODIUM_AVATARS)
                  const overflowCount = Math.max(0, groupSize - visible.length)
                  return (
                    <AvatarGroup className="justify-center pb-1">
                      {visible.map((entry) => (
                        <PodiumAvatar
                          key={entry.user_id}
                          entry={entry}
                          large={false}
                          isMe={entry.user_id === myId}
                          style={cfg.avatar}
                        />
                      ))}
                      {overflowCount > 0 && (
                        <AvatarGroupCount className="size-7 border border-hairline bg-surface-card text-xs font-bold text-ink sm:size-9">
                          +{overflowCount}
                        </AvatarGroupCount>
                      )}
                    </AvatarGroup>
                  )
                })()
              )}
              {groupSize === 1 && (
                <p className="w-full truncate text-sm font-bold text-ink sm:text-base">
                  {formatDisplayHandle(first.username, first.name)}
                </p>
              )}
              <p className="text-sm font-bold break-words text-ink sm:text-base">
                {first.value === 0 && metricUnit === "points"
                  ? "No points"
                  : `${first.value.toLocaleString("en-US")} ${metricUnit}`}
              </p>
              <div
                className={`flex w-full items-center justify-center rounded-t-xl border-x border-t text-lg font-bold text-ink sm:text-2xl ${cfg.pillar}`}
              >
                {rank}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
