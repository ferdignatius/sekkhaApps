import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { OtpVerificationView } from "../components/OtpVerificationView"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it("keeps resend available and omits the success notice after a failed request", async () => {
  vi.useFakeTimers()
  const resend = vi.fn().mockResolvedValue({ sent: false })
  render(<OtpVerificationView
    email="member@gmail.com"
    error="Could not resend the code."
    isLoading={false}
    restartRequired={false}
    onVerify={vi.fn()}
    onResend={resend}
    onBack={() => {}}
  />)

  act(() => vi.advanceTimersByTime(60_000))
  await act(() => Promise.resolve(fireEvent.click(screen.getByRole("button", { name: "Resend Verification Code" }))))

  expect(resend).toHaveBeenCalledOnce()
  expect(screen.queryByText(/a new verification code has been sent/i)).toBeNull()
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Resend Verification Code" })
  expect(button.disabled).toBe(false)
})
