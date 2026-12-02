import type { ModuleDefinition } from "@/shell/registry"

export const peopleModule: ModuleDefinition = {
  name: "people",
  navItems: [],
  pengurusNavItems: [{ label: "People", to: "/people", icon: "Users" }],
}
