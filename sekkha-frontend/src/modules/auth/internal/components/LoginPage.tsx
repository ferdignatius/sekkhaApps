// Feature: auth-flow
// LoginPage — /login route component.
// Requirements: 2.1, 2.8–2.13

import { useEffect, useState, useSyncExternalStore } from "react"
import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  WebAuthnAbortService,
} from "@simplewebauthn/browser"
import { useNavigate, useSearch } from "@tanstack/react-router"
import { useAuth } from "../hooks/useAuth"
import { useLoginForm } from "../hooks/useLoginForm"
import { navigateToSafeRedirect } from "../utils/routeGuards"
import { AuthLayout } from "./AuthLayout"
import { AuthForm } from "./AuthForm"
import { AuthError } from "../context/authReducer"

const noopSubscribe = () => () => {}
const getServerPasskeySupport = () => false

function isPasskeyCancellation(error: unknown) {
  return (
    error instanceof Error &&
    ["AbortError", "NotAllowedError"].includes(error.name)
  )
}

function passkeyErrorMessage(error: unknown) {
  return error instanceof AuthError
    ? error.message
    : "Passkey sign-in could not be completed. Please try again."
}

/**
 * Login page rendered at route `/login`.
 *
 * - Redirects to `/home` if already authenticated (req 2.8)
 * - Uses AuthLayout for responsive card centering (req 2.9)
 * - Displays app heading "Sekkha" above the card (req 2.10)
 * - Delegates form state to useLoginForm (req 2.11–2.13)
 */
export function LoginPage() {
  const { authState, loginWithPasskey } = useAuth()
  // Browser capabilities are available only after hydrating the server markup.
  const supportsPasskeys = useSyncExternalStore(
    noopSubscribe,
    browserSupportsWebAuthn,
    getServerPasskeySupport
  )
  const [passkeyLoading, setPasskeyLoading] = useState(false)
  const [passkeyError, setPasskeyError] = useState<string | null>(null)
  const navigate = useNavigate()
  const search = useSearch({ from: "/login" })

  const {
    fields,
    errors,
    isLoading,
    apiError,
    handleChange,
    handleBlur,
    handleSubmit,
    dismissApiError,
  } = useLoginForm()

  // Redirect authenticated users away while preserving valid ?redirectTo= (req 2.8)
  useEffect(() => {
    if (authState.status === "authenticated") {
      if (authState.onboardingCompleted === false) {
        void navigate({ to: "/onboarding" })
      } else {
        navigateToSafeRedirect(navigate, search.redirectTo, "/home")
      }
    }
  }, [
    authState.status,
    authState.onboardingCompleted,
    navigate,
    search.redirectTo,
  ])

  useEffect(() => {
    if (authState.status === "authenticated") return
    let active = true
    let ceremonyStarted = false
    void browserSupportsWebAuthnAutofill()
      .then((supported) => {
        if (!supported || !active) return
        ceremonyStarted = true
        void loginWithPasskey(true).catch(() => {
          // Opportunistic autofill failures (abort/conflict/network) must not surface as user errors
        })
      })
      .catch(() => {})
    return () => {
      active = false
      if (ceremonyStarted) WebAuthnAbortService.cancelCeremony()
    }
  }, [authState.status, loginWithPasskey])

  async function handlePasswordSubmit() {
    WebAuthnAbortService.cancelCeremony()
    setPasskeyError(null)
    await handleSubmit()
  }

  if (authState.status === "authenticated") {
    return null
  }

  return (
    <main>
      <AuthLayout>
        <AuthForm
          mode="login"
          onSubmit={handlePasswordSubmit}
          isLoading={isLoading}
          apiError={passkeyError || apiError}
          onInputChange={() => {
            setPasskeyError(null)
            dismissApiError()
          }}
          {...(supportsPasskeys
            ? {
                onPasskeySignIn: async () => {
                  WebAuthnAbortService.cancelCeremony()
                  setPasskeyLoading(true)
                  setPasskeyError(null)
                  dismissApiError()
                  await Promise.resolve()
                  try {
                    await loginWithPasskey(false)
                  } catch (error: unknown) {
                    if (!isPasskeyCancellation(error)) {
                      setPasskeyError(passkeyErrorMessage(error))
                    }
                  } finally {
                    setPasskeyLoading(false)
                  }
                },
                passkeyLoading,
              }
            : {})}
          fields={fields}
          errors={errors}
          onFieldChange={handleChange}
          onFieldBlur={handleBlur}
        />
      </AuthLayout>
    </main>
  )
}
