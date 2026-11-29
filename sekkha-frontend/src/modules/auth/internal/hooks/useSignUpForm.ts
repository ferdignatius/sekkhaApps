// Feature: auth-flow
// useSignUpForm — manages Sign Up form state, field validation, and submit logic.
// Requirements: 1.11–1.16, 3.1–3.10, 7.1–7.5

import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { validateSignUpForm } from "../utils/validator"
import { useAuth } from "./useAuth"
import { AuthError } from "../context/authReducer"

// ─── Types ─────────────────────────────────────────────────────────────────────

type SignUpField = "name" | "email" | "password" | "confirmPassword" | "agreeToPrivacy"

type FieldErrors = Partial<Record<SignUpField, string>>

export interface UseSignUpFormReturn {
  step: "form" | "otp"
  fields: {
    name: string
    email: string
    password: string
    confirmPassword: string
    agreeToPrivacy?: boolean
  }
  errors: FieldErrors
  isLoading: boolean
  apiError: string | null
  otpError: string | null
  restartOtp: boolean
  isVerifyingOtp: boolean
  handleChange: (field: string, value: string | boolean) => void
  handleBlur: (field: string) => void
  handleSubmit: () => Promise<void>
  handleVerifyOtp: (otp: string) => Promise<void>
  handleResendOtp: () => Promise<{ sent: boolean; retryAfterSeconds?: number }>
  handleBackToForm: () => void
  dismissApiError: () => void
  setApiError: (message: string | null) => void
}

// ─── Hook ──────────────────────────────────────────────────────────────────────

export function useSignUpForm(): UseSignUpFormReturn {
  const { requestRegisterOtp, verifyRegisterOtp, resendRegisterOtp } = useAuth()
  const navigate = useNavigate()

  const [step, setStep] = useState<"form" | "otp">("form")
  const [fields, setFields] = useState<{
    name: string
    email: string
    password: string
    confirmPassword: string
    agreeToPrivacy?: boolean
  }>({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    agreeToPrivacy: false,
  })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [isLoading, setIsLoading] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [otpError, setOtpError] = useState<string | null>(null)
  const [restartOtp, setRestartOtp] = useState(false)
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false)
  // Track whether the apiError was visible when the user starts typing
  const [apiErrorDismissed, setApiErrorDismissed] = useState(false)

  // ── handleChange ─────────────────────────────────────────────────────────────
  function handleChange(field: string, value: string | boolean) {
    setFields((prev) => ({ ...prev, [field]: value }))

    if (field === "agreeToPrivacy" && value === true) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next.agreeToPrivacy
        return next
      })
    }

    // Dismiss the API error banner on first keystroke after it appeared (req 7.5)
    if (apiError && !apiErrorDismissed) {
      setApiError(null)
      setApiErrorDismissed(true)
    }
  }

  // ── handleBlur ──────────────────────────────────────────────────────────────
  function handleBlur(field: string) {
    // Only validate this specific field on blur (req 3.7, 3.8)
    const result = validateSignUpForm(fields)
    const fieldError = result.errors.find((e) => e.field === field)

    setErrors((prev) => {
      if (fieldError) {
        // Field still invalid — keep / set its error
        return { ...prev, [field]: fieldError.message }
      } else {
        // Field now valid — clear its error
        const next = { ...prev }
        delete next[field as SignUpField]
        return next
      }
    })
  }

  // ── handleSubmit (Requests OTP) ─────────────────────────────────────────────
  async function handleSubmit(): Promise<void> {
    const result = validateSignUpForm(fields)

    if (!result.isValid) {
      // Map array of errors into a field → message record
      const mapped: FieldErrors = {}
      for (const err of result.errors) {
        mapped[err.field as SignUpField] = err.message
      }
      setErrors(mapped)
      return
    }

    setIsLoading(true)
    setApiError(null)
    setApiErrorDismissed(false)

    try {
      await requestRegisterOtp(fields.email, fields.password, fields.name)
      setStep("otp")
      setOtpError(null)
      setRestartOtp(false)
    } catch (error) {
      if (error instanceof AuthError) {
        switch (error.code) {
          case "EMAIL_ALREADY_EXISTS":
            setApiError(
              error.message ||
                "Email is already registered. Please sign in or use a different email."
            )
            setErrors((prev) => ({
              ...prev,
              email:
                error.message ||
                "Email is already registered. Please sign in or use a different email.",
            }))
            break
          case "VALIDATION_ERROR": {
            const { email, name, password } = error.fields ?? {}
            if (email || name || password) setErrors({ email, name, password })
            else setApiError(error.message)
            break
          }
          default:
            setApiError(
              error.message ||
                "An error occurred while sending the verification code."
            )
        }
      } else {
        setApiError("An error occurred. Please try again in a moment.")
      }
    } finally {
      setIsLoading(false)
    }
  }

  // ── handleVerifyOtp ─────────────────────────────────────────────────────────
  async function handleVerifyOtp(otp: string): Promise<void> {
    if (isVerifyingOtp || restartOtp) return
    setIsVerifyingOtp(true)
    setOtpError(null)

    try {
      await verifyRegisterOtp(fields.email, otp)
      void navigate({ to: "/onboarding" })
    } catch (error) {
      if (error instanceof AuthError) {
        setOtpError(error.message)
        if (error.code === "OTP_LOCKED") setRestartOtp(true)
      } else {
        setOtpError("Incorrect or invalid verification code. Please try again.")
      }
    } finally {
      setIsVerifyingOtp(false)
    }
  }

  // ── handleResendOtp ─────────────────────────────────────────────────────────
  async function handleResendOtp() {
    setOtpError(null)
    try {
      if (restartOtp) await requestRegisterOtp(fields.email, fields.password, fields.name)
      else await resendRegisterOtp(fields.email)
      setRestartOtp(false)
      return { sent: true }
    } catch (error) {
      if (error instanceof AuthError) {
        setOtpError(error.message)
        if (error.code === "REGISTRATION_EXPIRED") setRestartOtp(true)
      } else {
        setOtpError("Failed to resend code. Please try again later.")
      }
      return { sent: false, retryAfterSeconds: error instanceof AuthError ? error.retryAfterSeconds : undefined }
    }
  }

  // ── handleBackToForm ────────────────────────────────────────────────────────
  function handleBackToForm() {
    setStep("form")
    setOtpError(null)
  }

  // ── dismissApiError ──────────────────────────────────────────────────────────
  function dismissApiError() {
    setApiError(null)
  }

  return {
    step,
    fields,
    errors,
    isLoading,
    apiError,
    otpError,
    restartOtp,
    isVerifyingOtp,
    handleChange,
    handleBlur,
    handleSubmit,
    handleVerifyOtp,
    handleResendOtp,
    handleBackToForm,
    dismissApiError,
    setApiError,
  }
}
