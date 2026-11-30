import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { api } from "@/lib/api"
import { ServiceRolesCard } from "../components/ServiceRolesCard"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function mockPeriods(
  annual: { id: string; label: string; count: number }[],
  semester = annual
) {
  vi.spyOn(api, "get").mockResolvedValue([
    {
      key: "annual",
      roles: annual,
      start_date: "2025-12-31T17:00:00Z",
      end_date: "2026-12-31T16:59:59.999Z",
    },
    {
      key: "semester",
      roles: semester,
      start_date: "2026-06-30T17:00:00Z",
      end_date: "2026-12-31T16:59:59.999Z",
    },
  ])
}

it("draws the same five annual axes for both series and ranks each active period independently", async () => {
  HTMLElement.prototype.scrollIntoView ??= vi.fn()
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    width: 288,
    height: 208,
    top: 0,
    right: 288,
    bottom: 208,
    left: 0,
    toJSON: () => ({}),
  })
  const annual = [
    "Instrumentalist",
    "Puja Leader",
    "Usher",
    "Audio Operator",
    "MC",
    "Setup",
  ].map((label, index) => ({ id: label, label, count: 9 - index }))
  mockPeriods(annual, [
    { ...annual[5], count: 4 },
    { ...annual[0], count: 2 },
  ])
  const { container } = render(<ServiceRolesCard />)
  const select = await screen.findByRole("combobox", { name: "Ranking period" })
  expect(select.textContent).toContain("This Year")
  expect(screen.getByText("This Year includes This Semester")).toBeTruthy()
  const polygons = container.querySelectorAll(".recharts-radar-polygon")
  expect(polygons).toHaveLength(2)
  expect(polygons[0].querySelector("path")?.getAttribute("d")).not.toBe(
    polygons[1].querySelector("path")?.getAttribute("d")
  )
  const ticks = container.querySelectorAll(
    ".recharts-polar-angle-axis-tick-value"
  )
  expect([...ticks].map((tick) => tick.textContent)).toEqual([
    "Instrumen…",
    "Puja Lead…",
    "Usher",
    "Audio Ope…",
    "MC",
  ])
  const ranking = () =>
    within(screen.getByRole("list", { name: "Service role rankings" }))
  expect(ranking().getAllByRole("listitem")).toHaveLength(3)
  fireEvent.click(screen.getByRole("button", { name: "View all" }))
  expect(ranking().getAllByRole("listitem")).toHaveLength(6)
  fireEvent.keyDown(select, { key: "Enter" })
  fireEvent.click(await screen.findByRole("option", { name: "This Semester" }))
  expect(
    ranking()
      .getAllByRole("listitem")
      .map((row) => row.textContent)
  ).toEqual(["Setup4×", "Instrumentalist2×"])
  expect(container.querySelectorAll(".recharts-radar-polygon")).toHaveLength(2)
})

it.each([1, 2])("shows a compact comparison for %i role(s)", async (count) => {
  const annual = [
    { id: "a", label: "Usher", count: 3 },
    { id: "b", label: "MC", count: 2 },
  ].slice(0, count)
  mockPeriods(annual, [annual[0]])
  const { container } = render(<ServiceRolesCard />)
  const list = within(
    await screen.findByRole("list", { name: "Role counts by period" })
  )
  expect(list.getAllByRole("listitem")).toHaveLength(count)
  const firstRole = within(list.getAllByRole("listitem")[0])
  expect(firstRole.getByText("This Year")).toBeTruthy()
  expect(firstRole.getByText("This Semester")).toBeTruthy()
  expect(firstRole.getAllByText("3×")).toHaveLength(2)
  expect(screen.queryByRole("combobox")).toBeNull()
  expect(container.querySelector("[data-chart]")).toBeNull()
})

it("shows an empty state for a year without service", async () => {
  mockPeriods([])
  render(<ServiceRolesCard />)
  expect(await screen.findByText("No service roles yet this year")).toBeTruthy()
  expect(screen.queryByRole("combobox")).toBeNull()
})
