import type { ModuleDefinition } from "@/shell/registry"

export const profileModule: ModuleDefinition = {
  name: "profile",
  navItems: [{ label: "Profile", to: "/profile", icon: "User" }],
}
