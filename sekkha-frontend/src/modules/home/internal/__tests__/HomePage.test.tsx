import { describe, it, expect, beforeEach, vi, afterEach } from "vitest"
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react"
import { AuthContext } from "@/modules/auth/internal/context/AuthContext"
import { initialAuthState } from "@/modules/auth/internal/context/authReducer"
import type { AuthState } from "@/modules/auth/internal/context/authReducer"
import { HomePage } from "../components/HomePage"
import { api } from "@/lib/api"

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/home" }),
}))

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
  },
}))

vi.mock("../components/DhammaWidget", () => ({
  DhammaWidget: () => <div data-testid="dhamma-widget">Mock Dhamma Widget</div>,
}))

vi.mock("@/components/common/MemberQrModal", () => ({
  MemberQrModal: ({ open, onClose, name, userNumber }: any) =>
    open ? (
      <div data-testid="mock-qr-modal">
        <span>{name}</span>
        <span>{userNumber}</span>
        <button type="button" onClick={onClose}>
          Close QR
        </button>
      </div>
    ) : null,
}))

const mockDashboardData = {
  profile: {
    name: "Siddhartha Gautama",
    user_number: "2026111101",
    role: "member",
    points: 420,
  },
  season: {
    id: "sea_1",
    name: "Season Dhamma 2026",
    code: "S2026-01",
    start_date: "2026-01-01T00:00:00Z",
    end_date: "2026-12-31T23:59:59Z",
    target_attendance: 20,
    current_attendance: 8,
    days_left: 48,
  },
}

const mockStreakData = {
  current_streak: 5,
  longest_streak: 8,
  last_attended: "2026-11-10T10:00:00Z",
}

const mockUpcomingEvents = [
  {
    id: "evt_1",
    title: "Sunday Puja & Meditation",
    event_date: "2026-11-15T09:00:00Z",
    status: "scheduled",
    is_eligible: true,
    category: "Weekly Service",
    location: "Main Dhammasala",
  },
]

const mockAttendances = {
  items: [
    {
      event_id: "evt_0",
      event_title: "Sunday Puja",
      event_date: "2026-11-10T09:00:00Z",
      method: "qr_code",
      points_earned: 25,
      scanned_at: "2026-11-10T10:30:00Z",
    },
  ],
}

function mockHomeSuccess(overrides: { home?: any; streak?: any } = {}) {
  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path === "/home") return Promise.resolve(overrides.home ?? mockDashboardData)
    if (path === "/users/me/streak") return Promise.resolve(overrides.streak ?? mockStreakData)
    if (path.startsWith("/events")) return Promise.resolve(mockUpcomingEvents)
    if (path.startsWith("/users/me/attendances")) return Promise.resolve(mockAttendances)
    return Promise.resolve(null)
  })
}

function renderHomePage(authStateOverride: Partial<AuthState> = {}) {
  const authState: AuthState = {
    ...initialAuthState,
    status: "authenticated",
    userId: "usr_123",
    role: "member",
    name: "Siddhartha Gautama",
    ...authStateOverride,
  }

  const contextValue: any = {
    authState,
    login: vi.fn(),
    register: vi.fn(),
    requestRegisterOtp: vi.fn(),
    verifyRegisterOtp: vi.fn(),
    resendRegisterOtp: vi.fn(),
    logout: vi.fn(),
    updateUser: vi.fn(),
    refreshUser: vi.fn(),
  }

  return render(
    <AuthContext.Provider value={contextValue}>
      <HomePage />
    </AuthContext.Provider>
  )
}

describe("HomePage Component Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it("renders loading skeletons in Hero and highlights without flashing empty states while fetching", () => {
    vi.mocked(api.get).mockImplementation(() => new Promise(() => {}))
    renderHomePage()

    expect(screen.getByRole("status").textContent).toContain("Loading dashboard...")
    expect(screen.queryByText("No upcoming events at the moment.")).toBeNull()
    expect(screen.queryByText("No recent activity yet.")).toBeNull()
    expect(screen.queryByText(/Attendance: 0 \/ 12/)).toBeNull()
  })

  it("renders dashboard greeting, karma points, streak count and upcoming events upon success", async () => {
    mockHomeSuccess()
    renderHomePage()

    await waitFor(() => {
      expect(screen.getByText(/Good (morning|afternoon|evening)\./i)).toBeDefined()
    })

    expect(screen.getByText("420")).toBeDefined()
    expect(screen.getByText("Karma Points")).toBeDefined()
    expect(screen.getByText("Streak")).toBeDefined()
    expect(screen.getByText("5")).toBeDefined()
    expect(screen.getByText("Sunday Puja & Meditation")).toBeDefined()
    expect(screen.getByText("Season Dhamma 2026")).toBeDefined()
  })

  it("renders error alert with retry button when API fails and re-fetches on click", async () => {
    mockHomeSuccess()
    const success = vi.mocked(api.get).getMockImplementation()!
    vi.mocked(api.get).mockImplementation((path, options) =>
      path === "/home" ? Promise.reject(new Error("Network disconnect")) : success(path, options)
    )
    renderHomePage()

    await waitFor(() => {
      expect(screen.getByText("Failed to load dashboard. Please try again.")).toBeDefined()
    })

    const retryButton = screen.getByRole("button", { name: "Retry" })
    expect(retryButton).toBeDefined()

    mockHomeSuccess()
    fireEvent.click(retryButton)

    await waitFor(() => {
      expect(screen.getByText(/Good (morning|afternoon|evening)\./i)).toBeDefined()
    })
  })

  it("renders Home while a section is pending and retries only failed sections", async () => {
    let rejectEvents!: (error: Error) => void
    const upcoming = new Promise<never>((_, reject) => { rejectEvents = reject })
    mockHomeSuccess()
    const success = vi.mocked(api.get).getMockImplementation()!
    vi.mocked(api.get).mockImplementation((path, options) => {
      if (path === "/users/me/streak") return Promise.reject(new Error("Offline"))
      if (path.startsWith("/events")) return upcoming
      return success(path, options)
    })

    renderHomePage()
    expect(await screen.findByText("420")).toBeTruthy()
    expect(await screen.findByText("Sunday Puja")).toBeTruthy()
    expect(await screen.findByText("Failed to load streak.")).toBeTruthy()
    expect(screen.queryByText("0w Streak")).toBeNull()
    rejectEvents(new Error("Offline"))
    expect(await screen.findByText("Failed to load upcoming event.")).toBeTruthy()

    mockHomeSuccess()
    vi.mocked(api.get).mockClear()
    fireEvent.click(screen.getByRole("button", { name: "Retry streak" }))
    expect(await screen.findByText("5w Streak")).toBeTruthy()
    expect(vi.mocked(api.get).mock.calls.map(([path]) => path)).toEqual(["/users/me/streak"])
    expect(screen.getByText("Failed to load upcoming event.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Retry upcoming event" }))
    expect(await screen.findByText("Sunday Puja & Meditation")).toBeTruthy()
  })

  it("distinguishes failed recent activity from empty activity and retries it independently", async () => {
    const path = "/users/me/attendances?limit=5"
    mockHomeSuccess()
    const success = vi.mocked(api.get).getMockImplementation()!
    vi.mocked(api.get).mockImplementation((resource, options) =>
      resource === path ? Promise.reject(new Error("Offline")) : success(resource, options)
    )

    renderHomePage()
    expect(await screen.findByText("Failed to load recent activity.")).toBeTruthy()
    expect(screen.queryByText("No recent activity yet.")).toBeNull()
    expect(await screen.findByText("Sunday Puja & Meditation")).toBeTruthy()

    mockHomeSuccess()
    vi.mocked(api.get).mockClear()
    fireEvent.click(screen.getByRole("button", { name: "Retry recent activity" }))
    expect(await screen.findByText("Sunday Puja")).toBeTruthy()
    expect(vi.mocked(api.get).mock.calls.map(([resource]) => resource)).toEqual([path])
  })

  it("opens QR modal when Show QR card button is clicked and closes on close action", async () => {
    mockHomeSuccess()
    renderHomePage()

    await waitFor(() => {
      expect(screen.getByText(/Good (morning|afternoon|evening)\./i)).toBeDefined()
    })

    const qrButtons = screen.getAllByRole("button", { name: "Attendance QR Code" })
    const activeQrButton = qrButtons.find((btn) => !btn.hasAttribute("disabled")) ?? qrButtons[0]
    fireEvent.click(activeQrButton)

    await waitFor(() => {
      expect(screen.getByTestId("mock-qr-modal")).toBeDefined()
    })

    const closeBtn = screen.getByRole("button", { name: "Close QR" })
    fireEvent.click(closeBtn)

    await waitFor(() => {
      expect(screen.queryByTestId("mock-qr-modal")).toBeNull()
    })
  })

  it("opens All Menus drawer with NO search <input> mounted until user taps Search, preventing mobile auto-focus/keyboard", async () => {
    mockHomeSuccess()
    renderHomePage()

    await waitFor(() => {
      expect(screen.getByText(/Good (morning|afternoon|evening)\./i)).toBeDefined()
    })

    const seeMoreBtn = screen.getByRole("button", { name: /See More/i })
    fireEvent.click(seeMoreBtn)

    // Initially renders an inert button trigger — zero <input> in DOM so iOS Safari cannot auto-focus or pop keyboard
    const searchTrigger = await screen.findByRole("button", {
      name: "Search menus and features",
    })
    expect(searchTrigger.tagName).toBe("BUTTON")
    expect(screen.queryByRole("textbox", { name: "Search menus and features" })).toBeNull()

    // Tapping the search trigger synchronously mounts and focuses the real <Input>
    fireEvent.click(searchTrigger)
    const searchInput = screen.getByRole("textbox", {
      name: "Search menus and features",
    }) as HTMLInputElement
    expect(document.activeElement).toBe(searchInput)

    fireEvent.change(searchInput, { target: { value: "Leaderboard" } })
    expect(searchInput.value).toBe("Leaderboard")
  })

  it("maps Home streak animation to 4-tier Lottie assets (Dead/Small/Medium/Big Fire) and handles Paused status", async () => {
    const cases: Array<{
      streak: number
      status: "active" | "paused" | "inactive" | "expired"
      expectedTier: string
      expectedAsset: string
      expectPausedLabel: boolean
    }> = [
      {
        streak: 0,
        status: "inactive",
        expectedTier: "dormant",
        expectedAsset: "/streak-pack/streak-big.json",
        expectPausedLabel: false,
      },
      {
        streak: 1,
        status: "active",
        expectedTier: "starter",
        expectedAsset: "/streak-pack/streak-big.json",
        expectPausedLabel: false,
      },
      {
        streak: 3,
        status: "active",
        expectedTier: "rising",
        expectedAsset: "/streak-pack/streak-big.json",
        expectPausedLabel: false,
      },
      {
        streak: 4,
        status: "active",
        expectedTier: "milestone",
        expectedAsset: "/streak-pack/streak-big.json",
        expectPausedLabel: false,
      },
      {
        streak: 5,
        status: "paused",
        expectedTier: "dormant",
        expectedAsset: "/streak-pack/streak-big.json",
        expectPausedLabel: true,
      },
    ]

    for (const c of cases) {
      mockHomeSuccess({
        streak: {
          ...mockStreakData,
          current_streak: c.streak,
          status: c.status,
        },
      })

      renderHomePage()

      const flame = await screen.findByTestId("streak-flame")
      expect(flame.getAttribute("data-streak-tier")).toBe(c.expectedTier)
      expect(flame.getAttribute("data-streak-asset")).toBe(c.expectedAsset)
      expect(flame.getAttribute("data-streak-milestone")).toBe(
        c.expectedTier === "milestone" ? "true" : "false"
      )

      if (c.expectPausedLabel) {
        expect(
          screen.getByText(/Paused · Attend next event to reactivate/i)
        ).toBeDefined()
      } else {
        expect(
          screen.queryByText(/Paused · Attend next event to reactivate/i)
        ).toBeNull()
      }

      cleanup()
    }
  })
})
