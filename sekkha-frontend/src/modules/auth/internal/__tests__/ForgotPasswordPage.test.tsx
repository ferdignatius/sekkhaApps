import { describe, it, expect, beforeEach, vi, afterEach } from "vitest"
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react"
import { ForgotPasswordPage } from "../components/ForgotPasswordPage"
import { api } from "@/lib/api"

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
}))

vi.mock("@/lib/api", () => ({
  api: {
    post: vi.fn(),
  },
}))

describe("ForgotPasswordPage — Strict @gmail.com Validation", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it("blocks non-@gmail.com and malformed emails client-side before sending recovery OTP", () => {
    render(<ForgotPasswordPage />)

    const emailInput = screen.getByLabelText(/Your Account Email/i)
    const submitBtn = screen.getByRole("button", { name: /Send Reset Code/i })

    for (const invalidEmail of [
      "user@yahoo.com",
      "spam@mailinator.com",
      "user..name@gmail.com",
      "user@gmail.co",
    ]) {
      fireEvent.change(emailInput, { target: { value: invalidEmail } })
      fireEvent.click(submitBtn)

      expect(screen.getByText(/Please use a valid @gmail\.com email address/i)).toBeDefined()
      expect(api.post).not.toHaveBeenCalled()
    }
  })

  it("accepts normalized @gmail.com address and calls /auth/forgot-password/request", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      success: true,
      message: "Recovery code sent",
    })

    render(<ForgotPasswordPage />)

    const emailInput = screen.getByLabelText(/Your Account Email/i)
    fireEvent.change(emailInput, { target: { value: "  Member.One@GMAIL.com  " } })
    fireEvent.click(screen.getByRole("button", { name: /Send Reset Code/i }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/auth/forgot-password/request", {
        email: "member.one@gmail.com",
      }, expect.objectContaining({ signal: expect.anything() }))
    })
  })

  it("requests a fresh code for the same email after the reset token becomes invalid", async () => {
    vi.useFakeTimers()
    try {
      vi.mocked(api.post)
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ reset_token: "expired-token" })
        .mockRejectedValueOnce(Object.assign(new Error("raw backend text"), {
          status: 400,
          body: { data: { error_code: "INVALID_RESET_TOKEN" } },
        }))
        .mockResolvedValueOnce({})

      render(<ForgotPasswordPage />)
      fireEvent.change(screen.getByLabelText("Your Account Email"), { target: { value: "member@gmail.com" } })
      await act(() => Promise.resolve(fireEvent.click(screen.getByRole("button", { name: "Send Reset Code" }))))
      await act(() => Promise.resolve(
        fireEvent.paste(screen.getByLabelText("Recovery code digit 1"), {
          clipboardData: { getData: () => "123456" },
        })
      ))
      fireEvent.change(screen.getByLabelText("New Password", { exact: true }), { target: { value: "new-password" } })
      fireEvent.change(screen.getByLabelText("Confirm New Password"), { target: { value: "new-password" } })
      await act(() => Promise.resolve(fireEvent.click(screen.getByRole("button", { name: "Save New Password" }))))
      expect(screen.getByRole("alert").textContent).toContain("Request a new code")
      expect(screen.queryByText("raw backend text")).toBeNull()

      act(() => vi.advanceTimersByTime(60_000))
      await act(() => Promise.resolve(fireEvent.click(screen.getByRole("button", { name: "Request a new code" }))))
      expect(api.post).toHaveBeenLastCalledWith(
        "/auth/forgot-password/request", { email: "member@gmail.com" }, expect.any(Object)
      )
      expect(screen.getByRole("heading", { name: "Verify Code" })).toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })
})

