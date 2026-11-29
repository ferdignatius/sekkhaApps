import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { ArrowRightIcon, FingerprintIcon } from "lucide-react"
import { AuthErrorBanner } from "./AuthErrorBanner"
import { AuthFormField } from "./AuthFormField"
import { PrivacyPolicyModal } from "./PrivacyPolicyModal"
import { Button } from "@/components/base/Button"

type AuthFormMode = "sign-up" | "login"

interface AuthFormProps {
  mode: AuthFormMode
  onPasskeySignIn?: () => void
  passkeyLoading?: boolean
  onSubmit: () => Promise<void>
  isLoading: boolean
  apiError: string | null
  onInputChange?: () => void
  fields: {
    name?: string
    email?: string
    identifier?: string
    password: string
    confirmPassword?: string
    agreeToPrivacy?: boolean
  }
  errors: {
    name?: string
    email?: string
    identifier?: string
    password?: string
    confirmPassword?: string
    agreeToPrivacy?: string
  }
  onFieldChange: (field: string, value: any) => void
  onFieldBlur: (field: string) => void
}

export function AuthForm({
  mode,
  onPasskeySignIn,
  passkeyLoading = false,
  onSubmit,
  isLoading,
  apiError,
  onInputChange,
  fields,
  errors,
  onFieldChange,
  onFieldBlur,
}: AuthFormProps) {
  const isSignUp = mode === "sign-up"
  const [showPrivacyModal, setShowPrivacyModal] = useState(false)

  function handleChange(field: string, value: string | boolean) {
    onFieldChange(field, value)
    onInputChange?.()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    await onSubmit()
  }

  return (
    <>
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-5 font-sans"
        aria-label={isSignUp ? "Sign Up Form" : "Log In Form"}
      >
        {/* Mode Switcher Tabs — Category pill tabs in Clay style */}
        <div className="flex rounded-full border border-[#e5e5e5] bg-[#faf5e8] p-1">
          <Link
            to="/login"
            search={{ redirectTo: undefined }}
            className={`flex-1 cursor-pointer rounded-full py-2 text-center text-xs font-semibold transition-all ${
              !isSignUp
                ? "bg-[#0a0a0a] text-white shadow-xs"
                : "text-[#6a6a6a] hover:text-[#0a0a0a]"
            }`}
          >
            Sign In
          </Link>
          <Link
            to="/sign-up"
            className={`flex-1 cursor-pointer rounded-full py-2 text-center text-xs font-semibold transition-all ${
              isSignUp
                ? "bg-[#0a0a0a] text-white shadow-xs"
                : "text-[#6a6a6a] hover:text-[#0a0a0a]"
            }`}
          >
            Register
          </Link>
        </div>

        {/* API error banner */}
        <AuthErrorBanner message={apiError} />

        {/* Fields */}
        <div className="space-y-3.5">
          {/* Full Name field — Sign Up only */}
          {isSignUp && (
            <AuthFormField
              id="name"
              name="name"
              label="Full Name"
              type="text"
              placeholder="Your full name"
              value={fields.name ?? ""}
              onChange={(val) => handleChange("name", val)}
              onBlur={() => onFieldBlur("name")}
              error={errors.name}
            />
          )}

          {/* Email / Username field */}
          <AuthFormField
            id="email"
            name={isSignUp ? "email" : "identifier"}
            label={isSignUp ? "Email Address" : "Email or Username"}
            type={isSignUp ? "email" : "text"}
            autoComplete={!isSignUp ? "username webauthn" : "email"}
            placeholder={
              isSignUp ? "name@gmail.com" : "name@email.com or username"
            }
            helperText={
              isSignUp
                ? "Only @gmail.com email addresses are currently supported."
                : undefined
            }
            value={
              isSignUp
                ? (fields.email ?? "")
                : (fields.identifier ?? fields.email ?? "")
            }
            onChange={(val) => {
              handleChange(isSignUp ? "email" : "identifier", val)
              if (!isSignUp) handleChange("email", val)
            }}
            onBlur={() => {
              onFieldBlur(isSignUp ? "email" : "identifier")
              if (!isSignUp) onFieldBlur("email")
            }}
            error={isSignUp ? errors.email : errors.identifier || errors.email}
          />

          {/* Password field */}
          <AuthFormField
            id="password"
            label="Password"
            type="password"
            placeholder="Minimum 8 characters"
            value={fields.password}
            onChange={(val) => handleChange("password", val)}
            onBlur={() => onFieldBlur("password")}
            error={errors.password}
          />

          {/* Confirm password — Sign Up only */}
          {isSignUp && (
            <AuthFormField
              id="confirmPassword"
              label="Confirm Password"
              type="password"
              placeholder="Repeat your password"
              value={fields.confirmPassword ?? ""}
              onChange={(val) => handleChange("confirmPassword", val)}
              onBlur={() => onFieldBlur("confirmPassword")}
              error={errors.confirmPassword}
            />
          )}

          {/* Privacy Policy Checkbox & Trigger — Sign Up only (Mandatory) */}
          {isSignUp && (
            <div className="flex flex-col gap-1.5 pt-1 text-left">
              <label
                htmlFor="agreeToPrivacy"
                className="flex cursor-pointer items-start gap-2.5 text-xs text-[#3a3a3a] select-none"
              >
                <input
                  type="checkbox"
                  id="agreeToPrivacy"
                  checked={Boolean(fields.agreeToPrivacy)}
                  onChange={(e) => {
                    if (e.target.checked && !fields.agreeToPrivacy) {
                      // Open modal so user scrolls through policy
                      setShowPrivacyModal(true)
                    } else {
                      handleChange("agreeToPrivacy", e.target.checked)
                    }
                  }}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-[4px] border border-[#e5e5e5] bg-[#fffaf0] accent-[#0a0a0a]"
                />
                <span className="leading-relaxed">
                  I have read and agree to the{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      setShowPrivacyModal(true)
                    }}
                    className="inline cursor-pointer font-bold text-[#0a0a0a] underline underline-offset-2 hover:text-[#1a3a3a]"
                  >
                    Sekkha Privacy Policy
                  </button>
                  <span className="ml-0.5 text-[#ef4444]">*</span>
                </span>
              </label>

              {errors.agreeToPrivacy && (
                <p className="animate-in pl-6.5 text-xs font-medium text-[#ef4444] fade-in">
                  {errors.agreeToPrivacy}
                </p>
              )}
            </div>
          )}
        </div>

        {/* "Forgot password?" link — Login only */}
        {!isSignUp && (
          <div className="-mt-1 flex justify-end">
            <Link
              to="/forgot-password"
              className="cursor-pointer text-xs font-semibold text-[#0a0a0a] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        )}

        {/* Submit Button — Clay button-primary token */}
        <Button
          variant="filled"
          type="submit"
          disabled={isLoading}
          className="w-full"
        >
          {isLoading ? (
            <>
              <svg
                aria-hidden="true"
                className="size-4 animate-spin"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4Z"
                />
              </svg>
              <span>{isSignUp ? "Creating Account..." : "Signing in..."}</span>
            </>
          ) : (
            <>
              <span>{isSignUp ? "Create Account" : "Sign In"}</span>
              <ArrowRightIcon className="ml-1 size-4" />
            </>
          )}
        </Button>
        {!isSignUp && onPasskeySignIn && (
          <>
            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">
              <span className="h-px flex-1 bg-hairline" />
              <span>Or use a passkey</span>
              <span className="h-px flex-1 bg-hairline" />
            </div>
            <Button type="button" variant="outline" className="w-full" disabled={passkeyLoading || isLoading} onClick={onPasskeySignIn}>
              <FingerprintIcon className="mr-2 size-4" aria-hidden="true" />
              {passkeyLoading ? "Waiting for your device..." : "Sign in with Passkey"}
            </Button>
          </>
        )}
        <Link
          to="/"
          className="mt-3 block w-full text-center text-sm font-medium text-[#6a6a6a] transition-colors hover:text-[#0a0a0a] focus-visible:ring-2 focus-visible:ring-[#0a0a0a]/20 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          Cancel
        </Link>
      </form>

      {/* Privacy Policy Modal with Scroll-to-bottom agreement */}
      <PrivacyPolicyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
        onAgree={() => {
          handleChange("agreeToPrivacy", true)
        }}
      />
    </>
  )
}
