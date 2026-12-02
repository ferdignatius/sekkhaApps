import type { ModuleDefinition } from "@/shell/registry"

export const eventsModule: ModuleDefinition = {
  name: "events",
  navItems: [{ label: "Events", to: "/events", icon: "CalendarDays" }],
}
