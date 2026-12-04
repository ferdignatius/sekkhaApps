import { EventCalendar as Calendar } from "@/components/ui/EventCalendar"
import type { EventCalendarProps } from "@/components/ui/EventCalendar"
import { cn } from "@/lib/utils"

export type { EventDotItem } from "@/components/ui/EventCalendar"

export function EventCalendar(props: EventCalendarProps) {
  return (
    <div
      className={cn(
        "min-w-0",
        "[&_button[aria-pressed]]:min-h-11 [&_button[aria-pressed]]:w-full [&_button[aria-pressed]]:max-w-11",
        "[&_button[aria-label='Previous_month']]:size-11 [&_button[aria-label='Next_month']]:size-11",
        "[&_button[title='Reset_to_current_month']]:min-h-11 [&_button[title='Reset_to_current_month']]:text-sm"
      )}
    >
      <Calendar {...props} />
    </div>
  )
}
