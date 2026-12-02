// Feature: auth-flow
// Route: /login
// Requirements: 2.1, 5.2

import { createFileRoute } from "@tanstack/react-router"
import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url"
import { LoginPage } from "@/modules/auth"

export const Route = createFileRoute("/login")({
  component: LoginPage,
  head: () => ({
    links: [
      {
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href: interLatin,
        crossOrigin: "anonymous",
      },
    ],
  }),
  validateSearch: (
    search: Record<string, unknown>
  ): { redirectTo?: string } => ({
    redirectTo:
      typeof search.redirectTo === "string" ? search.redirectTo : undefined,
  }),
})
