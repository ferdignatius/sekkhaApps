import { describe, it, expect, vi, afterEach } from "vitest"
import {
  render,
  screen,
  cleanup,
  waitFor,
  within,
  fireEvent,
} from "@testing-library/react"
import { AuthContext } from "@/modules/auth/internal/context/AuthContext"
import { initialAuthState } from "@/modules/auth/internal/context/authReducer"
import type {
  AuthState,
  UserRole,
} from "@/modules/auth/internal/context/authReducer"
import { api } from "@/lib/api"
import { LeaderboardPage } from "../components/LeaderboardPage"
import type { LeaderboardEntry } from "../types"

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function makeEntries(
  count: number,
  userIdAtRank?: { id: string; rank: number }
) {
  return Array.from({ length: count }).map((_, idx) => {
    const rank = idx + 1
    const isTarget = userIdAtRank?.rank === rank
    const entry: LeaderboardEntry = {
      rank,
      user_id: isTarget ? userIdAtRank.id : `usr_${rank}`,
      username: isTarget ? "current_member" : `member_${rank}`,
      name: isTarget ? "Current Member" : `Member ${rank}`,
      initials: isTarget ? "CM" : `M${rank}`,
      value: Math.max(10, (count - idx) * 20),
      label: `${Math.max(10, (count - idx) * 20)} points`,
      role:
        rank === 1
          ? "admin"
          : rank === 2
            ? "activist"
            : rank === 4
              ? "organizer"
              : "member",
    }
    return entry
  })
}

function renderLeaderboard(
  payload: any,
  userId = "usr_me",
  role: UserRole = "admin"
) {
  const getSpy = vi.spyOn(api, "get").mockResolvedValue(payload)

  const authState: AuthState = {
    ...initialAuthState,
    status: "authenticated",
    userId,
    role,
    username: "current_member",
    name: "Current Member",
  }

  return {
    getSpy,
    ...render(
      <AuthContext.Provider value={{ authState } as any}>
        <LeaderboardPage />
      </AuthContext.Provider>
    ),
  }
}

describe("LeaderboardPage Top 10, Bottom Self-Rank (>10) & Visual Role/Self Separation", () => {
  it("never renders a floating bottom rank bar and keeps Top 10 clean when user ranks #1", async () => {
    const entries = makeEntries(10, { id: "usr_me", rank: 1 })
    const { getSpy } = renderLeaderboard({
      entries,
      my_rank: {
        rank: 1,
        value: 200,
        initials: "CM",
        username: "current_member",
      },
      season: {
        id: "s_1",
        name: "Semester 2 · 2026",
        start_date: "2026-07-01T00:00:00Z",
        end_date: "2026-12-31T00:00:00Z",
        days_left: 52,
        target_attendance: 500,
      },
      available_periods: [
        {
          id: "s_1",
          key: "semester",
          name: "Semester 2 · 2026",
          start_date: "2026-07-01T00:00:00Z",
          end_date: "2026-12-31T00:00:00Z",
          days_left: 52,
          target_attendance: 500,
          is_active: true,
          is_custom: false,
        },
        {
          id: "a_1",
          key: "annual",
          name: "Annual · 2026",
          start_date: "2026-01-01T00:00:00Z",
          end_date: "2026-12-31T00:00:00Z",
          days_left: 52,
          target_attendance: 1000,
          is_active: true,
          is_custom: false,
        },
      ],
      community_goal: {
        current: 150,
        target: 500,
        label: "Community Attendance Target",
      },
    })

    await waitFor(() => {
      expect(screen.getByText("@current_member")).toBeTruthy()
    })

    expect(getSpy.mock.calls[0]?.[0]).toMatch(/&limit=50(&|$)/)

    // No floating bottom bar & no redundant static mobile card above podium
    expect(screen.queryByLabelText("Your ranking quick view")).toBeNull()
    expect(screen.queryByLabelText("Your leaderboard position")).toBeNull()
    expect(screen.queryByLabelText("Your ranking outside Top 10")).toBeNull()

    // Podium #1 uses gold/ochre exclusive YOU badge and appears once
    const youBadge = screen.getByTestId("self-you-badge")
    expect(youBadge.className).toContain("bg-clay-ochre")
    expect(screen.getAllByText("@current_member")).toHaveLength(1)

    // Organizer at rank #4 displays subtle caption text, NOT a competing pill badge
    const orgCaption = screen.getByText("Organizer")
    expect(orgCaption.className).not.toContain("rounded-full")
  })

  it("places user rank card below Rank #10 (with separator) instead of a floating bottom bar when user ranks #15", async () => {
    const entries = makeEntries(10)
    renderLeaderboard({
      entries,
      my_rank: {
        rank: 15,
        value: 40,
        initials: "CM",
        username: "current_member",
        role: "activist",
        is_in_top: false,
      },
      season: {
        id: "s_1",
        name: "Semester 2 · 2026",
        start_date: "2026-07-01T00:00:00Z",
        end_date: "2026-12-31T00:00:00Z",
        days_left: 52,
        target_attendance: 500,
      },
      available_periods: [],
      community_goal: {
        current: 120,
        target: 500,
        label: "Community Attendance Target",
      },
    })

    await waitFor(() => {
      expect(screen.getByLabelText("Your ranking outside Top 10")).toBeTruthy()
    })

    // No floating bar at viewport bottom
    expect(screen.queryByLabelText("Your ranking quick view")).toBeNull()

    const outsideSection = screen.getByLabelText("Your ranking outside Top 10")
    expect(outsideSection.textContent).toContain("15")
    expect(outsideSection.textContent).toContain("@current_member")
    expect(outsideSection.textContent).toContain("40")

    // Gold YOU pill rendered cleanly once
    const youBadge = screen.getByTestId("self-you-badge")
    expect(youBadge.className).toContain("bg-clay-ochre")
  })

  it("highlights user cleanly in-place inside Ranks 4-10 without duplicating row at bottom or floating", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    const entries = makeEntries(10, { id: "usr_me", rank: 6 })
    const getSpy = vi
      .spyOn(api, "get")
      .mockRejectedValueOnce(new Error("Timeout"))
      .mockResolvedValueOnce({
        entries,
        my_rank: {
          rank: 6,
          value: 100,
          initials: "CM",
          username: "current_member",
        },
        season: {
          id: "s_1",
          name: "Semester 2 · 2026",
          start_date: "2026-07-01T00:00:00Z",
          end_date: "2026-12-31T00:00:00Z",
          days_left: 52,
          target_attendance: 500,
        },
        available_periods: [],
        community_goal: {
          current: 200,
          target: 500,
          label: "Community Attendance Target",
        },
      })

    const authState: AuthState = {
      ...initialAuthState,
      status: "authenticated",
      userId: "usr_me",
      role: "admin",
      username: "current_member",
    }

    render(
      <AuthContext.Provider value={{ authState } as any}>
        <LeaderboardPage />
      </AuthContext.Provider>
    )

    await waitFor(() => {
      expect(screen.getByText(/Unable to load leaderboard/i)).toBeTruthy()
    })

    fireEvent.click(screen.getByRole("button", { name: /Try again/i }))

    await waitFor(() => {
      expect(screen.getByText("@current_member")).toBeTruthy()
    })

    expect(getSpy).toHaveBeenCalledTimes(2)
    expect(screen.queryByLabelText("Your ranking quick view")).toBeNull()
    expect(screen.queryByLabelText("Your ranking outside Top 10")).toBeNull()
    expect(screen.getAllByText("@current_member")).toHaveLength(1)
    expect(screen.getByTestId("self-you-badge").className).toContain(
      "bg-clay-ochre"
    )
    consoleSpy.mockRestore()
  })

  it("switches metric between points and attendance and refetches leaderboard data", async () => {
    const entries = makeEntries(5, { id: "usr_me", rank: 1 })
    const { getSpy } = renderLeaderboard({
      entries,
      my_rank: {
        rank: 1,
        value: 8,
        initials: "CM",
        username: "current_member",
      },
      season: {
        id: "s_1",
        name: "Semester 2 · 2026",
        start_date: "2026-07-01T00:00:00Z",
        end_date: "2026-12-31T00:00:00Z",
        days_left: 52,
        target_attendance: 500,
      },
      available_periods: [
        {
          id: "s_1",
          key: "semester",
          name: "Semester 2 · 2026",
          start_date: "2026-07-01T00:00:00Z",
          end_date: "2026-12-31T00:00:00Z",
          days_left: 52,
          target_attendance: 500,
          is_active: true,
          is_custom: false,
        },
      ],
      community_goal: {
        current: 150,
        target: 500,
        label: "Community Attendance Target",
      },
    })

    await waitFor(() => {
      expect(screen.getByText("@current_member")).toBeTruthy()
    })

    expect(
      screen.getByRole("heading", { name: "Semester 2 · 2026" })
    ).toBeTruthy()
    expect(screen.getByText(/All Members/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy()
    expect(
      screen.queryByRole("button", { name: /Refresh leaderboard/i })
    ).toBeNull()

    // Streak tab is completely removed from leaderboard
    expect(screen.queryByRole("tab", { name: /Streak/i })).toBeNull()

    // Switch to Attendance metric tab
    const attendanceTab = screen.getByRole("tab", { name: /Check-ins/i })
    fireEvent.mouseDown(attendanceTab, { button: 0 })
    fireEvent.click(attendanceTab)

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringContaining("metric=attendance"),
        expect.anything()
      )
    })
  })

  it("allows selecting a past/archived season and displays its final standings & winner", async () => {
    const activeEntries = makeEntries(5, { id: "usr_me", rank: 2 })
    const pastEntries = makeEntries(4)
    pastEntries[0] = {
      ...pastEntries[0],
      name: "Vassa Champion",
      username: "vassa_champ",
      value: 950,
      label: "950 points",
    }

    const activePayload = {
      entries: activeEntries,
      my_rank: {
        rank: 2,
        value: 80,
        initials: "CM",
        username: "current_member",
      },
      season: {
        id: "s_1",
        name: "Semester 2 · 2026",
        start_date: "2026-07-01T00:00:00Z",
        end_date: "2026-12-31T00:00:00Z",
        days_left: 52,
        target_attendance: 500,
      },
      available_periods: [
        {
          id: "s_1",
          key: "semester",
          name: "Semester 2 · 2026",
          start_date: "2026-07-01T00:00:00Z",
          end_date: "2026-12-31T00:00:00Z",
          days_left: 52,
          target_attendance: 500,
          is_active: true,
          is_custom: false,
        },
      ],
      archived_periods: [
        {
          id: "season_past_2025",
          key: "custom",
          name: "Vassa Retreat 2025",
          code: "VASSA-2025",
          start_date: "2025-07-01T00:00:00Z",
          end_date: "2025-09-30T23:59:59Z",
          days_left: 0,
          target_attendance: 250,
          is_active: false,
          is_custom: true,
          is_archived: true,
        },
      ],
      community_goal: {
        current: 150,
        target: 500,
        label: "Community Attendance Target",
      },
    }

    const pastPayload = {
      ...activePayload,
      entries: pastEntries,
      active_period: activePayload.archived_periods[0],
      season: {
        id: "season_past_2025",
        name: "Vassa Retreat 2025",
        start_date: "2025-07-01T00:00:00Z",
        end_date: "2025-09-30T23:59:59Z",
        days_left: 0,
        target_attendance: 250,
      },
    }

    const getSpy = vi.spyOn(api, "get").mockImplementation((url: string) => {
      if (url.includes("period=season_past_2025")) {
        return Promise.resolve(pastPayload as any)
      }
      return Promise.resolve(activePayload as any)
    })

    const authState: AuthState = {
      ...initialAuthState,
      status: "authenticated",
      userId: "usr_me",
      role: "admin",
      username: "current_member",
      name: "Current Member",
    }

    render(
      <AuthContext.Provider value={{ authState } as any}>
        <LeaderboardPage />
      </AuthContext.Provider>
    )

    const filter = await screen.findByRole("button", { name: "Filter" })
    fireEvent.click(filter)
    fireEvent.click(
      await screen.findByRole("radio", { name: /Vassa Retreat 2025/ })
    )
    fireEvent.click(screen.getByRole("checkbox", { name: "Members" }))
    expect(getSpy).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    fireEvent.click(filter)
    expect(
      (
        await screen.findByRole<HTMLInputElement>("radio", {
          name: /Semester 2/,
        })
      ).checked
    ).toBe(true)
    expect(
      screen.getByRole<HTMLInputElement>("checkbox", { name: "Members" })
        .checked
    ).toBe(true)

    fireEvent.click(screen.getByRole("radio", { name: /Vassa Retreat 2025/ }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Members" }))
    fireEvent.click(screen.getByRole("button", { name: "Apply" }))

    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringMatching(
          /roles=aktivis%2Cpengurus.*period=season_past_2025/
        ),
        expect.anything()
      )
    })

    await waitFor(() => {
      expect(
        screen.getByText(/Archived Season · Final Standings/i)
      ).toBeTruthy()
      expect(screen.getByText("@vassa_champ")).toBeTruthy()
    })
    expect(getSpy).toHaveBeenCalledTimes(2)
  })

  it("searches archived names and years inside the Filter panel", async () => {
    vi.spyOn(api, "get").mockResolvedValue({
      active_period: {
        id: "sem2_2026",
        key: "semester",
        name: "Semester 2 · 2026",
        start_date: "2026-07-01T00:00:00.000Z",
        end_date: "2026-12-31T23:59:59.000Z",
        days_left: 42,
        target_attendance: 12,
        is_active: true,
        is_custom: false,
      },
      available_periods: [
        {
          id: "sem2_2026",
          key: "semester",
          name: "Semester 2 · 2026",
          start_date: "2026-07-01T00:00:00.000Z",
          end_date: "2026-12-31T23:59:59.000Z",
          days_left: 42,
          target_attendance: 12,
          is_active: true,
          is_custom: false,
        },
      ],
      archived_periods: [
        {
          id: "season_sem1_2026",
          key: "semester",
          name: "Semester 1 · 2026",
          code: "2026-SEM1",
          start_date: "2026-01-01T00:00:00.000Z",
          end_date: "2026-06-30T23:59:59.000Z",
          days_left: 0,
          target_attendance: 12,
          is_active: false,
          is_custom: false,
          is_archived: true,
        },
        {
          id: "season_vassa_2025",
          key: "custom",
          name: "Vassa Retreat 2025",
          code: "VASSA-2025",
          start_date: "2025-07-01T00:00:00.000Z",
          end_date: "2025-10-15T23:59:59.000Z",
          days_left: 0,
          target_attendance: 10,
          is_active: false,
          is_custom: true,
          is_archived: true,
        },
        {
          id: "season_annual_2024",
          key: "annual",
          name: "Annual · 2024",
          code: "2024-ANNUAL",
          start_date: "2024-01-01T00:00:00.000Z",
          end_date: "2024-12-31T23:59:59.000Z",
          days_left: 0,
          target_attendance: 24,
          is_active: false,
          is_custom: false,
          is_archived: true,
        },
      ],
      season: {
        name: "Semester 2 · 2026",
        start_date: "2026-07-01T00:00:00.000Z",
        end_date: "2026-12-31T23:59:59.000Z",
        days_left: 42,
        target_attendance: 12,
      },
      community: {
        total_checkins: 2,
        total_points: 85,
        target_checkins: 500,
        active_members: 1,
      },
      leaderboard: [],
    } as any)

    const authState: AuthState = {
      ...initialAuthState,
      status: "authenticated",
      userId: "usr_me",
      role: "member",
      username: "member1",
      name: "Member One",
    }

    render(
      <AuthContext.Provider value={{ authState } as any}>
        <LeaderboardPage />
      </AuthContext.Provider>
    )

    fireEvent.click(await screen.findByRole("button", { name: "Filter" }))

    expect(await screen.findByText("Semester 1 · 2026")).toBeTruthy()
    expect(screen.getByText("Vassa Retreat 2025")).toBeTruthy()
    expect(screen.getByText("Annual · 2024")).toBeTruthy()

    // Filter by year 2025
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "2025" },
    })
    expect(screen.queryByText("Semester 1 · 2026")).toBeNull()
    expect(screen.getByText("Vassa Retreat 2025")).toBeTruthy()
    expect(screen.queryByText("Annual · 2024")).toBeNull()

    // Search by name
    fireEvent.change(screen.getByLabelText(/Search past seasons/i), {
      target: { value: "Annual" },
    })
    expect(screen.queryByText("Vassa Retreat 2025")).toBeNull()
    expect(screen.getByText("Annual · 2024")).toBeTruthy()
  })

  it("shows multiple avatars directly in each podium rank", async () => {
    const entries = makeEntries(10, { id: "usr_me", rank: 4 }).map(
      (entry, index) => {
        const rank = index < 3 ? 1 : index < 5 ? 2 : index < 9 ? 3 : 4
        return { ...entry, rank, value: 250 - 10 * rank }
      }
    )
    renderLeaderboard({
      entries,
      my_rank: { rank: 2, value: 230, is_in_top: true },
    })
    const podium = within(await screen.findByRole("region", { name: "Podium" }))
    for (const [rank, count] of [
      [1, 3],
      [2, 2],
      [3, 4],
    ]) {
      const pillar = within(
        podium.getByRole("listitem", { name: `Rank ${rank}` })
      )
      expect(pillar.getAllByRole("img")).toHaveLength(Math.min(3, count))
      if (count > 3) {
        expect(pillar.getByText(`+${count - 3}`)).toBeTruthy()
      }
      expect(pillar.getAllByText(`${250 - 10 * rank} points`)).toHaveLength(1)
    }
    expect(
      podium.getByRole("img", { name: "@current_member, you" })
    ).toBeTruthy()
    expect(podium.queryByRole("button")).toBeNull()
    expect(screen.getAllByTestId("self-you-badge")).toHaveLength(1)
  })

  it("shows all ten capped avatars and the viewer's actual shared rank underneath", async () => {
    const entries = makeEntries(10).map((entry) => ({
      ...entry,
      rank: 1,
      value: 50,
      group_size: 11,
    }))
    renderLeaderboard({
      entries,
      my_rank: { rank: 1, value: 50, is_in_top: false },
    })
    const pillar = within(
      await screen.findByRole("listitem", { name: "Rank 1" })
    )
    expect(pillar.getAllByRole("img")).toHaveLength(3)
    expect(pillar.getByText("+8")).toBeTruthy()
    expect(pillar.getByText("50 points")).toBeTruthy()
    const personalRank = within(
      screen.getByRole("region", { name: "Your ranking outside Top 10" })
    )
    expect(personalRank.getByText("50")).toBeTruthy()
    expect(personalRank.getByText("points")).toBeTruthy()
    expect(personalRank.getByText("1")).toBeTruthy()
    expect(screen.getAllByTestId("self-you-badge")).toHaveLength(1)
  })

  it("excludes zero-point entries from the podium and labels zero-point viewer as No rank", async () => {
    const entries = [
      { ...makeEntries(1)[0], rank: 1, value: 250 },
      { ...makeEntries(2)[1], rank: 2, value: 0 },
    ]
    renderLeaderboard({
      entries,
      my_rank: { rank: 0, value: 0, is_in_top: false },
    })
    const podium = within(await screen.findByRole("region", { name: "Podium" }))
    expect(podium.queryByText("No points")).toBeNull()
    const personalRank = within(
      screen.getByRole("region", { name: "Your ranking outside Top 10" })
    )
    expect(personalRank.getByText("No rank")).toBeTruthy()
    expect(personalRank.getByText("No points")).toBeTruthy()
  })

  it("omits the personal row when the API excludes the viewer from the group", async () => {
    renderLeaderboard({ entries: makeEntries(5), my_rank: null })
    await screen.findByRole("region", { name: "Podium" })
    expect(screen.queryByTestId("self-you-badge")).toBeNull()
  })

  it("shows Rank 4+ entries even when ties at Ranks 1-3 exceed 10 people", async () => {
    const entries: LeaderboardEntry[] = [
      { user_id: "u1", username: "top1", name: "Top 1", initials: "T1", rank: 1, value: 195, label: "195 points", role: "member" },
      ...Array.from({ length: 6 }, (_, i) => ({
        user_id: `u2_${i}`, username: `tie2_${i}`, name: `Tie2 ${i}`, initials: "T2", rank: 2, value: 180, label: "180 points", role: "member" as const,
      })),
      ...Array.from({ length: 12 }, (_, i) => ({
        user_id: `u3_${i}`, username: `tie3_${i}`, name: `Tie3 ${i}`, initials: "T3", rank: 3, value: 150, label: "150 points", role: "member" as const,
      })),
      { user_id: "u4", username: "rank4_user", name: "Rank 4", initials: "R4", rank: 4, value: 100, label: "100 points", role: "member" },
    ]
    renderLeaderboard({ entries, my_rank: { rank: 4, value: 100, is_in_top: true } })
    await screen.findByRole("region", { name: "Podium" })
    expect(screen.getByText("@rank4_user")).toBeTruthy()
    expect(screen.getByText("4")).toBeTruthy()
  })

  it("groups tied Rank 4+ entries with AvatarGroup + count and expands tied members on tap", async () => {
    const entries: LeaderboardEntry[] = [
      { user_id: "u1", username: "top1", name: "Top 1", initials: "T1", rank: 1, value: 200, label: "200 points", role: "member" },
      { user_id: "u2", username: "top2", name: "Top 2", initials: "T2", rank: 2, value: 180, label: "180 points", role: "member" },
      { user_id: "u3", username: "top3", name: "Top 3", initials: "T3", rank: 3, value: 150, label: "150 points", role: "member" },
      ...Array.from({ length: 5 }, (_, i) => ({
        user_id: i === 2 ? "usr_me" : `u4_${i}`,
        username: i === 2 ? "current_member" : `tied_${i}`,
        name: i === 2 ? "Current Member" : `Tied ${i}`,
        initials: i === 2 ? "CM" : `T${i}`,
        rank: 4,
        value: 100,
        label: "100 points",
        role: "member" as const,
      })),
    ]
    renderLeaderboard({ entries, my_rank: { rank: 4, value: 100, is_in_top: true } })
    await screen.findByRole("region", { name: "Podium" })

    const groupToggle = screen.getByRole("button", { name: /@current_member & 4 others/i })
    expect(within(groupToggle).getByText("+2")).toBeTruthy()
    expect(within(groupToggle).getByText("4")).toBeTruthy()
    expect(screen.queryByRole("list", { name: "Rank 4 tied members" })).toBeNull()

    fireEvent.click(groupToggle)
    const expandedList = screen.getByRole("list", { name: "Rank 4 tied members" })
    expect(within(expandedList).getAllByRole("listitem")).toHaveLength(5)
  })

  it("does not fetch /leaderboard or flash an error while authState is loading or unauthenticated", () => {
    const getSpy = vi.spyOn(api, "get")
    for (const status of ["loading", "unauthenticated"] as const) {
      cleanup()
      const authState: AuthState = {
        ...initialAuthState,
        status,
      }
      render(
        <AuthContext.Provider value={{ authState } as any}>
          <LeaderboardPage />
        </AuthContext.Provider>
      )
      expect(getSpy).not.toHaveBeenCalled()
      expect(screen.queryByRole("alert")).toBeNull()
    }
  })
})
