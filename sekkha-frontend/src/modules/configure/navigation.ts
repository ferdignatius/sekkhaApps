import type { ModuleDefinition } from "@/shell/registry"

export const configureModule: ModuleDefinition = {
  name: "configure",
  navItems: [],
  configureSections: [
    {
      label: "Master Data",
      icon: "Layers",
      items: [
        {
          label: "Schools Directory",
          to: "/configure/master/school",
          icon: "GraduationCap",
          hasRoute: true,
        },
        {
          label: "Event Categories",
          to: "/configure/master/event-type",
          icon: "Tag",
          hasRoute: true,
        },
        {
          label: "Badge Activity",
          to: "/configure/master/badge-activity",
          icon: "Award",
          hasRoute: true,
        },
      ],
    },
    {
      label: "Rules",
      icon: "Activity",
      items: [
        {
          label: "Season Leaderboard",
          to: "/configure/rules/season",
          icon: "Trophy",
          hasRoute: true,
        },
        {
          label: "Point Rules",
          to: "/configure/rules/points",
          icon: "Bolt",
          hasRoute: true,
        },
      ],
    },
  ],
}
