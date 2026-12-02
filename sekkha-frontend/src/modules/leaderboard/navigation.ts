import type { ModuleDefinition } from "@/shell/registry"

export const leaderboardModule: ModuleDefinition = {
  name: "leaderboard",
  navItems: [{ label: "Leaderboard", to: "/leaderboard", icon: "Trophy" }],
}
