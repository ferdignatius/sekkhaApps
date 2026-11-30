import { useMemo, useState } from "react"
import {
  AwardIcon,
  CheckIcon,
  ChevronDownIcon,
  SearchIcon,
  XIcon,
} from "lucide-react"
import { Button } from "@/components/base/Button"
import { Input } from "@/components/base/Input"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/base/Dialog"
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/base/Drawer"
import { useIsDesktop } from "@/hooks/useIsDesktop"
import type { AttendanceRecord } from "../types"

export interface BadgeActivityOption {
  id: string
  label: string
  bonus_points?: number
  bonusPoints?: number
}

export interface StagedRoleChange {
  user_id: string
  previous_badge_activity_id: string | null
  badge_activity_id: string | null
  name?: string
}

interface ServiceRoleAssignmentSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  canCorrectRoles: boolean
  records: AttendanceRecord[]
  badgeActivities: BadgeActivityOption[]
  loadingBadges: boolean
  hasMoreBadges: boolean
  loadingMoreBadges: boolean
  onLoadMoreBadges: () => void
  roleChanges: Record<string, StagedRoleChange>
  pendingCount: number
  tooManyRoles: boolean
  savingRoles: boolean
  reason: string
  onReasonChange: (value: string) => void
  roleError: { message: string; conflict?: boolean } | null
  onDiscardAndReload: () => void
  onStageRole: (record: AttendanceRecord, badgeId: string | null) => void
  onSave: () => void
  onCancel: () => void
}

export function ServiceRoleAssignmentSheet({
  open,
  onOpenChange,
  canCorrectRoles,
  records,
  badgeActivities,
  loadingBadges,
  hasMoreBadges,
  loadingMoreBadges,
  onLoadMoreBadges,
  roleChanges,
  pendingCount,
  tooManyRoles,
  savingRoles,
  reason,
  onReasonChange,
  roleError,
  onDiscardAndReload,
  onStageRole,
  onSave,
  onCancel,
}: ServiceRoleAssignmentSheetProps) {
  const isDesktop = useIsDesktop(640)
  const [expandedBadgeId, setExpandedBadgeId] = useState<string | null>(null)
  const [memberSearch, setMemberSearch] = useState("")

  const effectiveBadgeByUser = useMemo(() => {
    const map = new Map<string, string | null>()
    for (const rec of records) {
      const staged = roleChanges[rec.user_id]
      map.set(
        rec.user_id,
        staged ? staged.badge_activity_id : (rec.badge_activity_id ?? null)
      )
    }
    return map
  }, [records, roleChanges])

  const badgeLabelMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const b of badgeActivities) {
      map.set(b.id, b.label)
    }
    for (const rec of records) {
      if (rec.badge_activity_id && rec.badge_activity && !map.has(rec.badge_activity_id)) {
        map.set(rec.badge_activity_id, rec.badge_activity)
      }
    }
    return map
  }, [badgeActivities, records])

  const filteredRecords = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    if (!q) return records
    return records.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.user_number && r.user_number.toLowerCase().includes(q))
    )
  }, [records, memberSearch])

  const title = canCorrectRoles ? "Correct Service Roles" : "Edit Service Roles"
  const saveDisabled =
    savingRoles ||
    pendingCount === 0 ||
    tooManyRoles ||
    (canCorrectRoles && !reason.trim())

  const body = (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 sm:px-5">
      <p className="text-xs text-[#6a6a6a]">
        Select a badge to assign or remove attendees. Each attendee can hold 1
        service role per event.
      </p>

      {canCorrectRoles && (
        <Input
          label="Correction reason"
          value={reason}
          maxLength={500}
          disabled={savingRoles}
          placeholder="Explain why service roles are being corrected..."
          onChange={(e) => onReasonChange(e.target.value)}
        />
      )}

      {tooManyRoles && (
        <p role="alert" className="text-xs font-medium text-destructive">
          Select up to 250 changes per save.
        </p>
      )}

      {roleError && (
        <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <p role="alert">{roleError.message}</p>
          {roleError.conflict && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onDiscardAndReload}
            >
              Discard changes and reload
            </Button>
          )}
        </div>
      )}

      {loadingBadges && badgeActivities.length === 0 ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-[16px] border border-[#e5dec9] bg-[#faf5e8]"
            />
          ))}
        </div>
      ) : badgeActivities.length === 0 ? (
        <div className="rounded-[16px] border border-[#e5dec9] bg-[#faf5e8] p-6 text-center text-xs text-[#6a6a6a]">
          No active service role badges configured.
        </div>
      ) : (
        <div className="space-y-2.5">
          {badgeActivities.map((badge) => {
            const isExpanded = expandedBadgeId === badge.id
            const bonus = badge.bonus_points ?? badge.bonusPoints ?? 30
            const assignedUsers = records.filter(
              (r) => effectiveBadgeByUser.get(r.user_id) === badge.id
            )

            return (
              <div
                key={badge.id}
                className={`overflow-hidden rounded-[16px] border transition-colors ${
                  isExpanded
                    ? "border-[#0a0a0a] bg-[#fffaf0]"
                    : "border-[#e5dec9] bg-[#fffaf0]"
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => {
                    setExpandedBadgeId((prev) =>
                      prev === badge.id ? null : badge.id
                    )
                    setMemberSearch("")
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors hover:bg-[#faf5e8]/70"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#e5dec9] bg-[#faf5e8] text-[#9a6e14]">
                      <AwardIcon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0a0a0a]">
                        {badge.label}
                      </p>
                      <p className="text-[11px] font-medium text-[#6a6a6a] tabular-nums">
                        +{bonus} Pts · {assignedUsers.length} assigned
                      </p>
                    </div>
                  </div>
                  <ChevronDownIcon
                    className={`size-4 shrink-0 text-[#6a6a6a] transition-transform ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {assignedUsers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-[#e5dec9]/70 px-3.5 py-2.5">
                    {assignedUsers.map((user) => (
                      <span
                        key={user.user_id}
                        className="inline-flex items-center gap-1 rounded-full border border-[#e5dec9] bg-[#faf5e8] px-2.5 py-1 text-xs font-medium text-[#0a0a0a]"
                      >
                        <span className="max-w-[140px] truncate">
                          {user.name}
                        </span>
                        <button
                          type="button"
                          disabled={savingRoles}
                          aria-label={`Remove ${user.name} from ${badge.label}`}
                          onClick={() => onStageRole(user, null)}
                          className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-[#6a6a6a] hover:bg-[#e5dec9] hover:text-[#0a0a0a] disabled:cursor-not-allowed"
                        >
                          <XIcon className="size-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {isExpanded && (
                  <div className="space-y-2.5 border-t border-[#e5dec9] bg-[#faf5e8]/60 p-3">
                    <Input
                      type="search"
                      placeholder="Search attendee..."
                      aria-label={`Search attendee for ${badge.label}`}
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      className="h-9 rounded-full border-[#e5dec9] bg-[#fffaf0] text-xs"
                      startIcon={
                        <SearchIcon
                          className="size-3.5 text-[#6a6a6a]"
                          aria-hidden="true"
                        />
                      }
                    />

                    {filteredRecords.length === 0 ? (
                      <p className="py-3 text-center text-xs text-[#6a6a6a]">
                        No attendees match your search.
                      </p>
                    ) : (
                      <div className="max-h-48 divide-y divide-[#e5dec9]/70 overflow-y-auto rounded-[12px] border border-[#e5dec9] bg-[#fffaf0]">
                        {filteredRecords.map((rec) => {
                          const currentBadgeId =
                            effectiveBadgeByUser.get(rec.user_id) ?? null
                          const isSelected = currentBadgeId === badge.id
                          const otherBadgeLabel =
                            currentBadgeId && currentBadgeId !== badge.id
                              ? (badgeLabelMap.get(currentBadgeId) ??
                                rec.badge_activity ??
                                "Assigned")
                              : null
                          const isDisabled =
                            savingRoles || Boolean(otherBadgeLabel)

                          return (
                            <button
                              key={rec.user_id}
                              type="button"
                              role="checkbox"
                              aria-checked={isSelected}
                              disabled={isDisabled}
                              onClick={() =>
                                onStageRole(rec, isSelected ? null : badge.id)
                              }
                              className={`flex w-full items-center justify-between gap-2.5 px-3 py-2.5 text-left text-xs transition-colors ${
                                isDisabled
                                  ? "cursor-not-allowed opacity-50"
                                  : "cursor-pointer hover:bg-[#faf5e8]"
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold text-[#0a0a0a]">
                                  {rec.name}
                                </p>
                                {rec.user_number && (
                                  <p className="text-[11px] text-[#6a6a6a] tabular-nums">
                                    {rec.user_number}
                                  </p>
                                )}
                              </div>

                              {otherBadgeLabel ? (
                                <span className="shrink-0 rounded-full border border-[#e5dec9] bg-[#faf5e8] px-2 py-0.5 text-[10px] font-medium text-[#6a6a6a]">
                                  {otherBadgeLabel}
                                </span>
                              ) : (
                                <span
                                  className={`flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                    isSelected
                                      ? "border-[#0a0a0a] bg-[#0a0a0a] text-white"
                                      : "border-[#d4cbb3] bg-[#fffaf0]"
                                  }`}
                                >
                                  {isSelected && (
                                    <CheckIcon
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                </span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}

          {hasMoreBadges && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingMoreBadges}
              onClick={onLoadMoreBadges}
              className="w-full rounded-full border-[#e5dec9] bg-[#fffaf0] text-xs font-semibold"
            >
              {loadingMoreBadges ? "Loading badges..." : "Load more badges"}
            </Button>
          )}
        </div>
      )}
    </div>
  )

  const footer = (
    <div className="flex w-full items-center justify-between gap-2">
      <span className="text-xs font-medium text-[#6a6a6a]" role="status">
        {pendingCount} pending {pendingCount === 1 ? "change" : "changes"}
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={savingRoles}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={saveDisabled}
          onClick={onSave}
          className="rounded-full bg-[#0a0a0a] px-4 text-xs font-semibold text-white hover:bg-[#262626]"
        >
          {canCorrectRoles ? "Review point changes" : "Save service roles"}
        </Button>
      </div>
    </div>
  )

  if (!isDesktop) {
    return (
      <Drawer nested open={open} onOpenChange={onOpenChange}>
        <DrawerContent
          overlayClassName="z-[120]"
          className="z-[120] flex max-h-[88dvh] flex-col bg-[#fffaf0]"
        >
          <DrawerHeader className="border-b border-[#e5dec9] px-4 pt-2 pb-3 text-left">
            <DrawerTitle className="text-base font-bold text-[#0a0a0a]">
              {title}
            </DrawerTitle>
          </DrawerHeader>
          {body}
          <DrawerFooter className="border-t border-[#e5dec9] bg-[#fffaf0] px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {footer}
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="z-[120] flex max-h-[85dvh] flex-col gap-0 bg-[#fffaf0] p-0 sm:max-w-lg"
      >
        <DialogHeader className="border-b border-[#e5dec9] px-5 py-4">
          <DialogTitle className="text-base font-bold text-[#0a0a0a]">
            {title}
          </DialogTitle>
        </DialogHeader>
        {body}
        <DialogFooter className="border-t border-[#e5dec9] px-5 py-3.5">
          {footer}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
