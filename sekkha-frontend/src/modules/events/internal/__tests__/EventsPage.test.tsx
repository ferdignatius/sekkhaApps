import { describe, it, expect, beforeEach, vi, afterEach } from "vitest"
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react"
import { AuthContext } from "@/modules/auth/internal/context/AuthContext"
import { initialAuthState } from "@/modules/auth/internal/context/authReducer"
import type { AuthState } from "@/modules/auth/internal/context/authReducer"
import { api } from "@/lib/api"
import { EventsPage } from "../components/EventsPage"
import {
  sortEventsForDisplay,
  getDefaultSelectedDateForMonth,
  formatSelectedDate,
} from "../utils/eventOrdering"
import type { EventListItem, EventStatus } from "../types"

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
}))

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
}

function toWibKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function makeEvent(
  id: string,
  title: string,
  dateKey: string,
  hourUtcOrWib: string,
  status: EventStatus
): EventListItem {
  return {
    id,
    title,
    description: `${title} description`,
    location: "Dhammasala",
    event_date: `${dateKey}T${hourUtcOrWib}:00+07:00`,
    tag: "regular-puja",
    event_type: {
      id: "typ_1",
      code: "regular-puja",
      label: "Regular Puja",
      color: "#4262FF",
      default_point_reward: 50,
    },
    status,
    point_reward: 50,
  }
}

function renderEventsPage(eventsByMonth: Record<string, EventListItem[]>, allSearchEvents: EventListItem[] = []) {
  const getSpy = vi.spyOn(api, "get").mockImplementation((url: string) => {
    if (url.includes("/configure/event-types")) {
      return Promise.resolve([
        {
          id: "typ_1",
          code: "regular-puja",
          label: "Regular Puja",
          color: "#4262FF",
          default_point_reward: 50,
          is_active: true,
        },
      ]) as any
    }
    if (url.includes("search=")) {
      return Promise.resolve(allSearchEvents) as any
    }
    const match = url.match(/month=(\d{4}-\d{2})/)
    const monthKey = match ? match[1] : ""
    return Promise.resolve(eventsByMonth[monthKey] ?? []) as any
  })

  const authState: AuthState = {
    ...initialAuthState,
    status: "authenticated",
    userId: "usr_org_1",
    role: "organizer",
    name: "Organizer Sekkha",
  }

  return {
    getSpy,
    ...render(
      <AuthContext.Provider value={{ authState } as any}>
        <EventsPage />
      </AuthContext.Provider>
    ),
  }
}

describe("EventsPage — Always-Active Date (Default Today), No Full-Month Dump & Status Ordering", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it("keeps edit and duplicate disabled until full event detail is retried successfully", async () => {
    const date = toWibKey(new Date())
    const event = makeEvent("evt_hydration", "Hydration Test Event", date, "19:00", "scheduled")
    const { getSpy } = renderEventsPage({ [date.slice(0, 7)]: [event] })
    const originalGet = getSpy.getMockImplementation()!
    let rejectDetail!: (error: Error) => void
    const firstAttempt = new Promise<never>((_, reject) => { rejectDetail = reject })
    let detailCalls = 0

    getSpy.mockImplementation((path, options) => (
      path === "/events/evt_hydration"
        ? (++detailCalls === 1 ? firstAttempt : Promise.resolve(event) as never)
        : originalGet(path, options)
    ))

    try {
      fireEvent.click(await screen.findByText("Hydration Test Event"))
      const openMenu = () => fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "ArrowDown" })
      const edit = () => screen.getByRole("menuitem", { name: "Edit Event" })
      const duplicate = () => screen.getByRole("menuitem", { name: "Duplicate Event" })
      openMenu()
      expect(edit().getAttribute("aria-disabled")).toBe("true")
      expect(duplicate().getAttribute("aria-disabled")).toBe("true")
      rejectDetail(new Error("Unavailable"))
      expect(await screen.findByText(/Failed to load full event details/)).toBeTruthy()
      expect(edit().getAttribute("aria-disabled")).toBe("true")
      expect(duplicate().getAttribute("aria-disabled")).toBe("true")
      fireEvent.keyDown(edit(), { key: "Escape" })
      fireEvent.click(screen.getByRole("button", { name: "Retry event details" }))
      await waitFor(() => expect(detailCalls).toBe(2))
      openMenu()
      await waitFor(() => expect(edit().getAttribute("aria-disabled")).toBeNull())
      expect(duplicate().getAttribute("aria-disabled")).toBeNull()
    } finally {
      window.history.replaceState({}, "", "/events")
    }
  })

  it("defaults to Today as active date, omits Full Month/Show All buttons, and keeps Today selected when clicked again", async () => {
    const now = new Date()
    const todayKey = toWibKey(now)
    const [year, month, day] = todayKey.split("-").map(Number)
    const monthKey = `${year}-${String(month).padStart(2, "0")}`
    const otherDay = day === 2 ? 18 : 2
    const otherDayKey = `${monthKey}-${String(otherDay).padStart(2, "0")}`

    const todayLabel = new Date(year, month - 1, day).toLocaleDateString("en-US", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })
    const otherLabel = new Date(year, month - 1, otherDay).toLocaleDateString("en-US", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })

    const monthEvents: EventListItem[] = [
      makeEvent("evt_other_closed", "Earlier Closed Event", otherDayKey, "09:00", "closed"),
      makeEvent("evt_today_closed", "Today Morning Closed", todayKey, "07:00", "closed"),
      makeEvent("evt_today_sched", "Today Evening Puja", todayKey, "19:00", "scheduled"),
      makeEvent("evt_today_live", "Today Live Service", todayKey, "14:00", "active"),
    ]

    renderEventsPage({ [monthKey]: monthEvents })

    await waitFor(() => {
      expect(screen.getByText("Today Live Service")).toBeTruthy()
    })

    // Header date displays "day, date month year" in both full and short formats
    const headerTitleBtn = screen.getByTitle("Choose month and year")
    const fullHeaderText =
      headerTitleBtn.querySelector(".hidden.sm\\:inline")?.textContent ?? ""
    const shortHeaderText =
      headerTitleBtn.querySelector(".sm\\:hidden")?.textContent ?? ""
    expect(fullHeaderText).toMatch(/^[A-Za-z]+, \d{1,2} [A-Za-z]+ \d{4}$/)
    expect(fullHeaderText).toBe(formatSelectedDate(todayKey))
    expect(shortHeaderText).toMatch(/^[A-Za-z]+, \d{1,2} [A-Za-z]+ \d{4}$/)
    expect(shortHeaderText).toBe(formatSelectedDate(todayKey, "short"))

    // Full Month & Show All controls must not exist
    expect(screen.queryByRole("button", { name: /Full Month/i })).toBeNull()
    expect(screen.queryByRole("button", { name: /Show All/i })).toBeNull()

    // Closed event on other day is hidden by default (only Today's events render)
    expect(screen.queryByText("Earlier Closed Event")).toBeNull()
    expect(screen.getByText("Today Evening Puja")).toBeTruthy()
    expect(screen.getByText("Today Morning Closed")).toBeTruthy()

    // Priority order within active date: active -> scheduled -> closed
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual([
      "Today Live Service",
      "Today Evening Puja",
      "Today Morning Closed",
    ])

    // Clicking Today again on the calendar must NOT clear selectedDate
    const todayButtons = screen.getAllByRole("button", { name: todayLabel })
    expect(todayButtons[0].getAttribute("aria-pressed")).toBe("true")
    fireEvent.click(todayButtons[0])

    expect(todayButtons[0].getAttribute("aria-pressed")).toBe("true")
    expect(screen.queryByText("Earlier Closed Event")).toBeNull()

    // Clicking another date switches active date to show that day's events
    const otherButtons = screen.getAllByRole("button", { name: otherLabel })
    fireEvent.click(otherButtons[0])

    await waitFor(() => {
      expect(screen.getByText("Earlier Closed Event")).toBeTruthy()
    })
    expect(screen.queryByText("Today Live Service")).toBeNull()
  })

  it("keeps an active date selected across Prev/Next month navigation and restores Today cleanly", async () => {
    const now = new Date()
    const todayKey = toWibKey(now)
    const [year, month] = todayKey.split("-").map(Number)
    const currentMonthKey = `${year}-${String(month).padStart(2, "0")}`
    const nextMonthDate = new Date(year, month, 1)
    const nextMonthKey = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, "0")}`
    const nextMonthFirstKey = `${nextMonthKey}-01`
    const nextMonthFirstLabel = new Date(
      nextMonthDate.getFullYear(),
      nextMonthDate.getMonth(),
      1
    ).toLocaleDateString("en-US", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })

    const nextFirstEvent = makeEvent(
      "evt_next_1",
      "First Day Next Month",
      nextMonthFirstKey,
      "09:00",
      "scheduled"
    )
    const nextTenthEvent = makeEvent(
      "evt_next_10",
      "Tenth Day Next Month",
      `${nextMonthKey}-10`,
      "09:00",
      "scheduled"
    )

    renderEventsPage({
      [currentMonthKey]: [],
      [nextMonthKey]: [nextFirstEvent, nextTenthEvent],
    })

    // Click Next month -> automatically selects day 1 of next month
    fireEvent.click(screen.getAllByRole("button", { name: /Next month/i })[0])

    await waitFor(() => {
      expect(screen.getByText("First Day Next Month")).toBeTruthy()
    })
    expect(screen.queryByText("Tenth Day Next Month")).toBeNull()
    expect(
      screen.getAllByRole("button", { name: nextMonthFirstLabel })[0].getAttribute(
        "aria-pressed"
      )
    ).toBe("true")
  })

  it("allows global Search across dates/months and returns to the active date when cleared", async () => {
    const now = new Date()
    const todayKey = toWibKey(now)
    const [year, month, day] = todayKey.split("-").map(Number)
    const monthKey = `${year}-${String(month).padStart(2, "0")}`
    const otherDay = day === 2 ? 18 : 2
    const otherDayKey = `${monthKey}-${String(otherDay).padStart(2, "0")}`

    const todayEvent = makeEvent("evt_today", "Today Puja", todayKey, "10:00", "scheduled")
    const archivedEvent = makeEvent("evt_arch", "Archived Retreat", otherDayKey, "09:00", "closed")

    renderEventsPage({ [monthKey]: [todayEvent, archivedEvent] }, [archivedEvent])

    await waitFor(() => {
      expect(screen.getByText("Today Puja")).toBeTruthy()
    })
    expect(screen.queryByText("Archived Retreat")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: /^Search events$/i }))
    const searchInput = screen.getByPlaceholderText("Search events...")
    fireEvent.change(searchInput, { target: { value: "Retreat" } })

    await waitFor(() => {
      expect(screen.getByText("Archived Retreat")).toBeTruthy()
    })

    fireEvent.click(screen.getByRole("button", { name: /^Close search$/i }))

    await waitFor(() => {
      expect(screen.getByText("Today Puja")).toBeTruthy()
    })
    expect(screen.queryByText("Archived Retreat")).toBeNull()
  })

  it("auto-navigates activeMonth and selectedDate to a newly created event date", async () => {
    const now = new Date()
    const todayKey = toWibKey(now)
    const [year, month] = todayKey.split("-").map(Number)
    const currentMonthKey = `${year}-${String(month).padStart(2, "0")}`
    const futureMonthDate = new Date(year, month, 1)
    const futureMonthKey = `${futureMonthDate.getFullYear()}-${String(futureMonthDate.getMonth() + 1).padStart(2, "0")}`
    const futureDateKey = `${futureMonthKey}-15`

    const createdEvent = makeEvent(
      "evt_new_future",
      "Future New Puja",
      futureDateKey,
      "10:00",
      "scheduled"
    )

    const monthStore: Record<string, EventListItem[]> = {
      [currentMonthKey]: [],
      [futureMonthKey]: [],
    }

    vi.spyOn(api, "post").mockImplementation((url: string) => {
      if (url === "/events") {
        monthStore[futureMonthKey] = [createdEvent]
        return Promise.resolve(createdEvent) as any
      }
      return Promise.resolve({}) as any
    })

    renderEventsPage(monthStore)

    // Move to next month (day 01 active) so initialDate is guaranteed in the future
    fireEvent.click(screen.getAllByRole("button", { name: /Next month/i })[0])

    await waitFor(() => {
      expect(screen.getByText(/No events/i)).toBeTruthy()
    })

    // Open Create Event modal
    fireEvent.click(screen.getByRole("button", { name: /Create New Event/i }))

    await waitFor(() => {
      expect(screen.getByLabelText(/Event name/i)).toBeTruthy()
    })

    fireEvent.click(screen.getByRole("radio", { name: /Regular Puja/i }))
    fireEvent.change(screen.getByLabelText(/Event name/i), {
      target: { value: "Future New Puja" },
    })

    fireEvent.click(screen.getByRole("button", { name: /^Create Event$/i }))

    // Server returned event on the 15th -> activeDate must jump from 01 to 15 and display it immediately!
    await waitFor(() => {
      expect(screen.getByText("Future New Puja")).toBeTruthy()
    })
  })
})

describe("eventOrdering unit helpers", () => {
  it("formatSelectedDate formats YYYY-MM-DD as 'day, date month year' in long and short forms", () => {
    expect(formatSelectedDate("2026-11-11")).toBe("Wednesday, 11 November 2026")
    expect(formatSelectedDate("2026-11-11", "short")).toBe("Wed, 11 Nov 2026")
    expect(formatSelectedDate("2026-01-05")).toBe("Monday, 5 January 2026")
    expect(formatSelectedDate("2026-01-05", "short")).toBe("Mon, 5 Jan 2026")
  })

  it("getDefaultSelectedDateForMonth returns todayKey for current month and day 01 for other months", () => {
    const fixedNow = new Date("2026-11-11T10:00:00+07:00")
    expect(
      getDefaultSelectedDateForMonth(new Date("2026-11-01T00:00:00+07:00"), fixedNow)
    ).toBe("2026-11-11")
    expect(
      getDefaultSelectedDateForMonth(new Date("2026-12-01T00:00:00+07:00"), fixedNow)
    ).toBe("2026-12-01")
  })

  it("sortEventsForDisplay sorts active -> scheduled ASC -> closed -> cancel", () => {
    const items: EventListItem[] = [
      makeEvent("1", "Cancelled", "2026-11-11", "08:00", "cancel"),
      makeEvent("2", "Closed", "2026-11-11", "07:00", "closed"),
      makeEvent("3", "Sched Late", "2026-11-11", "19:00", "scheduled"),
      makeEvent("4", "Sched Early", "2026-11-11", "10:00", "scheduled"),
      makeEvent("5", "Live Now", "2026-11-11", "14:00", "active"),
    ]

    expect(sortEventsForDisplay(items).map((e) => e.id)).toEqual([
      "5",
      "4",
      "3",
      "2",
      "1",
    ])
  })
})

describe("EventsPage Category Filter Dropdown — Initial 5 + Infinite Scroll", () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it("loads initial 5 categories (limit=5) and loads page 2 when scrolling the category menu", async () => {
    const getSpy = vi.spyOn(api, "get").mockImplementation((url: string) => {
      if (url.includes("/configure/event-types")) {
        if (url.includes("page=2&limit=5")) {
          return Promise.resolve({
            items: [
              { id: "et_6", code: "retreat", label: "Retreat", color: "#8B5CF6", default_point_reward: 100, is_active: true },
            ],
            total: 6,
            page: 2,
            limit: 5,
            total_pages: 2,
            has_more: false,
          }) as any
        }
        return Promise.resolve({
          items: [
            { id: "et_1", code: "cat-1", label: "Category 1", color: "#4262FF", default_point_reward: 50, is_active: true },
            { id: "et_2", code: "cat-2", label: "Category 2", color: "#0D9488", default_point_reward: 50, is_active: true },
            { id: "et_3", code: "cat-3", label: "Category 3", color: "#EC4899", default_point_reward: 50, is_active: true },
            { id: "et_4", code: "cat-4", label: "Category 4", color: "#F59E0B", default_point_reward: 50, is_active: true },
            { id: "et_5", code: "cat-5", label: "Category 5", color: "#10B981", default_point_reward: 50, is_active: true },
          ],
          total: 6,
          page: 1,
          limit: 5,
          total_pages: 2,
          has_more: true,
        }) as any
      }
      return Promise.resolve([]) as any
    })

    const authState: AuthState = {
      ...initialAuthState,
      status: "authenticated",
      userId: "usr_org_1",
      role: "organizer",
      name: "Organizer Sekkha",
    }

    render(
      <AuthContext.Provider value={{ authState } as any}>
        <EventsPage />
      </AuthContext.Provider>
    )

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringContaining("/configure/event-types?is_active=true&page=1&limit=5&paginated=true")
      )
    })

    fireEvent.click(screen.getByTitle(/Filter by category/i))

    const listEl = screen.getByTestId("events-category-scroll-list")
    expect(within(listEl).getByText("Category 5")).toBeTruthy()
    expect(within(listEl).queryByText("Retreat")).toBeNull()

    Object.defineProperty(listEl, "scrollHeight", { value: 240, configurable: true })
    Object.defineProperty(listEl, "clientHeight", { value: 168, configurable: true })
    Object.defineProperty(listEl, "scrollTop", { value: 68, configurable: true })

    fireEvent.scroll(listEl)

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringContaining("/configure/event-types?is_active=true&page=2&limit=5&paginated=true")
      )
      expect(within(listEl).getByText("Retreat")).toBeTruthy()
    })
  })

  it("updates calendar dots dynamically when filtering by category and search query", async () => {
    const now = new Date()
    const todayKey = toWibKey(now)
    const [year, month, day] = todayKey.split("-").map(Number)
    const monthKey = `${year}-${String(month).padStart(2, "0")}`
    const otherDay = day === 15 ? 16 : 15
    const otherDayKey = `${monthKey}-${String(otherDay).padStart(2, "0")}`
    const otherLabel = new Date(year, month - 1, otherDay).toLocaleDateString("en-US", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })

    const monthEvents: EventListItem[] = [
      {
        ...makeEvent("evt_chanting", "Morning Chanting", otherDayKey, "09:00", "scheduled"),
        tag: "chanting",
        event_type: "chanting",
      },
      {
        ...makeEvent("evt_puja", "Evening Puja", todayKey, "19:00", "scheduled"),
        tag: "regular",
        event_type: "regular",
      },
    ]

    renderEventsPage({ [monthKey]: monthEvents })

    await waitFor(() => {
      expect(screen.getByText("Evening Puja")).toBeTruthy()
    })

    // Initially, otherDay has 1 calendar dot (Morning Chanting)
    const otherDayBtnsBefore = screen.getAllByRole("button", {
      name: new RegExp(otherLabel),
    })
    expect(otherDayBtnsBefore[0].querySelectorAll("span.rounded-full").length).toBeGreaterThan(0)

    // Filter by search query matching only Evening Puja -> otherDay dot disappears
    fireEvent.click(screen.getByRole("button", { name: /^Search events$/i }))
    const searchInput = screen.getByPlaceholderText(/Search events/i)
    fireEvent.change(searchInput, { target: { value: "Evening Puja" } })

    await waitFor(
      () => {
        const otherDayBtnsAfterSearch = screen.getAllByRole("button", {
          name: new RegExp(otherLabel),
        })
        expect(otherDayBtnsAfterSearch[0].querySelectorAll("span.rounded-full").length).toBe(0)
      },
      { timeout: 2500 }
    )

    // Clear search -> dot returns, then filter by "Regular" category -> otherDay dot disappears again
    fireEvent.change(searchInput, { target: { value: "" } })
    await waitFor(
      () => {
        const btns = screen.getAllByRole("button", {
          name: new RegExp(otherLabel),
        })
        expect(btns[0].querySelectorAll("span.rounded-full").length).toBeGreaterThan(0)
      },
      { timeout: 2500 }
    )

    // Open top-bar category filter and select "Chanting" -> today's Puja is filtered out, otherDay keeps dot
    fireEvent.click(screen.getByTitle(/Filter by category/i))
    const chantingChips = screen.getAllByRole("button", { name: /Chanting/i })
    fireEvent.click(chantingChips[0])

    await waitFor(() => {
      expect(screen.queryByText("Evening Puja")).toBeNull()
      const btns = screen.getAllByRole("button", {
        name: new RegExp(otherLabel),
      })
      expect(btns[0].querySelectorAll("span.rounded-full").length).toBeGreaterThan(0)
    })
  })

  it("expands the mobile event drawer over the calendar when scrolled down and allows collapsing back", async () => {
    const now = new Date()
    const todayKey = toWibKey(now)
    const [year, month] = todayKey.split("-").map(Number)
    const monthKey = `${year}-${String(month).padStart(2, "0")}`

    renderEventsPage({
      [monthKey]: [
        makeEvent("evt_1", "Morning Chanting", todayKey, "08:00", "scheduled"),
        makeEvent("evt_2", "Evening Puja", todayKey, "19:00", "scheduled"),
      ],
    })

    const drawer = await screen.findByTestId("events-list-drawer")
    expect(drawer.getAttribute("data-expanded")).toBe("false")

    // Create New Event is a bottom-right floating action button, not inside the drawer header
    expect(within(drawer).queryByRole("button", { name: /Create New Event/i })).toBeNull()
    const createFab = screen.getByRole("button", { name: /Create New Event/i })
    expect(createFab.className).toContain("fixed")
    expect(createFab.className).toContain("rounded-full")

    // Scrolling the drawer event list down expands it over the calendar
    const scrollArea = screen.getByTestId("events-drawer-scroll")
    Object.defineProperty(scrollArea, "scrollTop", { value: 40, configurable: true })
    fireEvent.scroll(scrollArea)

    expect(drawer.getAttribute("data-expanded")).toBe("true")

    // Clicking the drawer grab handle ("Show calendar") collapses the drawer back so the calendar is visible again
    fireEvent.click(within(drawer).getByRole("button", { name: /^Show calendar$/i }))
    expect(drawer.getAttribute("data-expanded")).toBe("false")
  })

  it("shows EventDetailSkeleton immediately for ?eventId=, fetches detail & attendances in parallel, and defers calendar fetch until Back", async () => {
    window.history.replaceState({}, "", "/events?eventId=evt_deep")

    let resolveDetail!: (value: EventListItem) => void
    const detailPromise = new Promise<EventListItem>((res) => {
      resolveDetail = res
    })

    const getSpy = vi.spyOn(api, "get").mockImplementation((url: string) => {
      if (url === "/events/evt_deep") {
        return detailPromise as any
      }
      if (url.startsWith("/events/evt_deep/attendances")) {
        return Promise.resolve({ attendances: [] }) as any
      }
      return Promise.resolve([]) as any
    })

    const authState: AuthState = {
      ...initialAuthState,
      status: "authenticated",
      userId: "usr_org_1",
      role: "organizer",
      name: "Organizer Sekkha",
    }

    render(
      <AuthContext.Provider value={{ authState } as any}>
        <EventsPage />
      </AuthContext.Provider>
    )

    // Detail skeleton shows right away without flashing calendar sheet
    expect(screen.getByTestId("event-detail-loading-skeleton")).toBeTruthy()
    expect(screen.queryByTestId("events-list-drawer")).toBeNull()

    // Both detail and attendances start in parallel, while monthly & master category fetches are deferred
    expect(getSpy).toHaveBeenCalledWith("/events/evt_deep", { noCache: true })
    expect(getSpy).toHaveBeenCalledWith(
      expect.stringContaining("/events/evt_deep/attendances")
    )
    expect(getSpy).not.toHaveBeenCalledWith(expect.stringContaining("month="))

    const todayKey = toWibKey(new Date())
    resolveDetail(makeEvent("evt_deep", "Deep Linked Puja", todayKey, "18:00", "scheduled"))

    await waitFor(() => {
      expect(screen.getAllByText("Deep Linked Puja").length).toBeGreaterThan(0)
    })

    // Going back switches to calendar and loads monthly events
    fireEvent.click(screen.getByRole("button", { name: "Back" }))
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringContaining("/events?month="),
        expect.anything()
      )
    })

    window.history.replaceState({}, "", "/events")
  })

  it("shows an Event not found state and lets the user return to calendar when ?eventId= fails", async () => {
    window.history.replaceState({}, "", "/events?eventId=evt_missing")

    const getSpy = vi.spyOn(api, "get").mockImplementation((url: string) => {
      if (url === "/events/evt_missing") {
        return Promise.reject(new Error("Not found")) as any
      }
      return Promise.resolve([]) as any
    })

    const authState: AuthState = {
      ...initialAuthState,
      status: "authenticated",
      userId: "usr_org_1",
      role: "organizer",
      name: "Organizer Sekkha",
    }

    render(
      <AuthContext.Provider value={{ authState } as any}>
        <EventsPage />
      </AuthContext.Provider>
    )

    await waitFor(() => {
      expect(screen.getByText("Event not found")).toBeTruthy()
    })

    fireEvent.click(screen.getByRole("button", { name: "Back to Events" }))
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringContaining("/events?month="),
        expect.anything()
      )
    })

    window.history.replaceState({}, "", "/events")
  })

  it("loads next search chunk via cursor InfiniteScrollFooter Load more in search mode", async () => {
    window.history.replaceState({}, "", "/events")
    const todayKey = toWibKey(new Date())

    const getSpy = vi.spyOn(api, "get").mockImplementation((url: string) => {
      if (url.includes("/configure/event-types")) {
        return Promise.resolve([]) as any
      }
      if (url.includes("/events?search=Dhamma") && url.includes("cursor=evt_1")) {
        return Promise.resolve({
          items: [
            makeEvent("evt_2", "Dhamma Talk 2", todayKey, "14:00", "scheduled"),
          ],
          has_more: false,
          next_cursor: null,
        }) as any
      }
      if (url.includes("/events?search=Dhamma")) {
        return Promise.resolve({
          items: [
            makeEvent("evt_1", "Dhamma Talk 1", todayKey, "09:00", "scheduled"),
          ],
          has_more: true,
          next_cursor: "evt_1",
        }) as any
      }
      return Promise.resolve([]) as any
    })

    const authState: AuthState = {
      ...initialAuthState,
      status: "authenticated",
      userId: "usr_org_1",
      role: "organizer",
      name: "Organizer Sekkha",
    }

    render(
      <AuthContext.Provider value={{ authState } as any}>
        <EventsPage />
      </AuthContext.Provider>
    )

    fireEvent.click(screen.getByRole("button", { name: /Search events/i }))
    const input = screen.getByPlaceholderText(/Search events/i)
    fireEvent.change(input, { target: { value: "Dhamma" } })
    fireEvent.keyDown(input, { key: "Enter" })

    await waitFor(() => {
      expect(screen.getByText("Dhamma Talk 1")).toBeTruthy()
    })

    fireEvent.click(screen.getByRole("button", { name: /Load more/i }))
    await waitFor(() => {
      expect(screen.getByText("Dhamma Talk 2")).toBeTruthy()
    })
    expect(getSpy).toHaveBeenCalledWith(
      expect.stringContaining("cursor=evt_1")
    )
  })
})
