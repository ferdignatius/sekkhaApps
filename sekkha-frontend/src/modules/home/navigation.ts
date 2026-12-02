import type { ModuleDefinition } from "@/shell/registry"

export const homeModule: ModuleDefinition = {
  name: "home",
  navItems: [{ label: "Home", to: "/home", icon: "Home" }],
}
export const dashboardModule = homeModule
