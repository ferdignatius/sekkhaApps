import type { ModuleDefinition } from "@/shell/registry"

export const pengurusModule: ModuleDefinition = {
  name: "pengurus",
  navItems: [],
  // Pengurus-only nav item (Community & Contributor Insights)
  pengurusNavItems: [
    { label: "Community Insights", to: "/insight", icon: "BarChart3" },
  ],
}
