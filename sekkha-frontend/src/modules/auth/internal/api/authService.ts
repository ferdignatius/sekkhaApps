// Feature: auth-flow
// Auth service: HTTP calls to backend auth endpoints with timeout support.
// Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 7.1, 7.2, 7.3, 7.4

import type { Dispatch } from "react"
import { AuthError } from "../context/authReducer"
import type { AuthAction, AuthErrorCode, UserRole } from "../context/authReducer"
import { API_BASE_URL, api, clearApiCache } from "@/lib/api"
import { safeStorage } from "@/lib/storage"
import { broadcastLogout, coordinatedRefreshSession } from "@/lib/authRefresh"
import { startAuthentication, browserSupportsWebAuthn } from "@simplewebauthn/browser"
import type { PublicKeyCredentialRequestOptionsJSON, PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser"

// ─── Constants ─────────────────────────────────────────────────────────────────

export const STORAGE_KEY = "sekkha_access_token" as const
export const PASSKEY_PROMPT_PENDING_KEY = "sekkha:passkey-prompt-pending"

// ─── Backend Response Types ────────────────────────────────────────────────────

export interface PasskeySummary { id: string; label: string | null; deviceType: string; backedUp: boolean; createdAt: string; lastUsedAt: string | null }

export interface VerifyUserResponse {
  id?: string
  userId?: string
  user_number?: string | number | bigint | null
  email?: string | null
  username?: string | null
  name?: string | null
  role?: string | null
  onboarding_completed?: boolean
  onboardingCompleted?: boolean
}

interface AuthSuccessResponse {
  accessToken: string
  passkey_enrollment_available?: boolean
  user: {
    id: string
    email: string
    username?: string
    name: string
    role: string
    onboarding_completed?: boolean
  }
}

interface ApiEnvelope<T> {
  status: "success" | "fail"
  code: number
  message: string
  data: T
}

function unwrap<T>(response: ApiEnvelope<T> | T): T {
  if (response && typeof response === "object" && "status" in response) {
    if ((response as ApiEnvelope<T>).status !== "success") {
      throw new Error((response as ApiEnvelope<T>).message)
    }
    return (response as ApiEnvelope<T>).data
  }
  return response as T
}

// ─── fetchWithTimeout ──────────────────────────────────────────────────────────

/**
 * Wrapper around `fetch` that aborts the request after `timeoutMs` milliseconds.
 * Throws `AuthError("NETWORK_TIMEOUT")` on abort/timeout.
 *
 * Requirements: 7.3 (timeout → banner with timeout message)
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, {
      ...options,
      credentials: "include",
      signal: controller.signal,
    })
    return response
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      throw new AuthError(
        "NETWORK_TIMEOUT",
        "The request timed out. Please try again."
      )
    }
    throw authError(error, "Something went wrong. Please try again.")
  } finally {
    clearTimeout(timeoutId)
  }
}

// ─── AuthService Factory ───────────────────────────────────────────────────────

const errorMessages = {
  EMAIL_ALREADY_REGISTERED: ["EMAIL_ALREADY_EXISTS", "Email is already registered. Please sign in or use a different email."],
  EMAIL_SEND_FAILED: ["EMAIL_SEND_FAILED", "We could not send the verification email. Please try again shortly."],
  INVALID_OR_EXPIRED_OTP: ["OTP_INVALID", "That code is incorrect or has expired. Check the code or request a new one."],
  OTP_MAX_ATTEMPTS_EXCEEDED: ["OTP_LOCKED", "Too many incorrect codes. Request a new code to continue."],
  REGISTRATION_SESSION_EXPIRED: ["REGISTRATION_EXPIRED", "Your registration code has expired. Request a new code to continue."],
  INVALID_RESET_TOKEN: ["RESET_EXPIRED", "Your password reset session is no longer valid. Request a new code to continue."],
  PASSKEY_CHALLENGE_EXPIRED: ["PASSKEY_EXPIRED", "Passkey sign-in timed out. Please try again."],
  PASSKEY_REAUTH_REQUIRED: ["PASSKEY_REAUTH_REQUIRED", "Confirm your password in Settings to add a passkey."],
  PASSKEY_PASSWORD_INVALID: ["PASSKEY_PASSWORD_INVALID", "Current password is incorrect."],
  PASSKEY_LIMIT_REACHED: ["PASSKEY_LIMIT_REACHED", "Your account has reached the passkey limit. Remove an unused passkey first."],
  PASSKEY_ALREADY_REGISTERED: ["PASSKEY_ALREADY_REGISTERED", "This passkey is already registered."],
} satisfies Record<string, [AuthErrorCode, string]>

type ErrorContext = "login" | "register" | "passkey" | undefined

function authFailure(status: number, body: unknown, fallback: string, context?: ErrorContext, retryAfter?: string | null) {
  const data = (body as { data?: { error_code?: unknown; fields?: Record<string, unknown>; retry_after_seconds?: number } } | null)?.data
  const code = typeof data?.error_code === "string" ? data.error_code : undefined
  if (status === 429) {
    const headerSeconds = Number(retryAfter)
    const seconds = headerSeconds > 0 ? headerSeconds : Number(data?.retry_after_seconds)
    if (Number.isFinite(seconds) && seconds > 0) {
      const wait = Math.ceil(seconds)
      return new AuthError("RATE_LIMITED", `Too many attempts. Try again in ${wait} ${wait === 1 ? "second" : "seconds"}.`, wait)
    }
    return new AuthError("RATE_LIMITED", "Too many attempts. Wait a moment and try again.")
  }
  if (code && Object.hasOwn(errorMessages, code)) {
    const [type, message] = errorMessages[code as keyof typeof errorMessages]
    return new AuthError(type, message)
  }
  if (code === "VALIDATION_ERROR") {
    const fields = Object.fromEntries(
      Object.entries(data?.fields ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string")
    )
    return new AuthError("VALIDATION_ERROR", "Check your details and try again.", undefined, fields)
  }
  if (context === "register" && status === 409 && !code) return new AuthError(...errorMessages.EMAIL_ALREADY_REGISTERED)
  if (status === 401 && context === "login") {
    return new AuthError("INVALID_CREDENTIALS", "Incorrect email/username or password. Please try again.")
  }
  if (status === 401 && context === "passkey") {
    return new AuthError("INVALID_CREDENTIALS", "This passkey couldn't be verified. It may have been removed or isn't available on this device. Try another passkey or use your password.")
  }
  if (status === 403 && code?.startsWith("CSRF_")) {
    return new AuthError("REQUEST_BLOCKED", "Open Sekkha directly in your browser and try again.")
  }
  if (status >= 500) {
    return new AuthError("SERVER_UNAVAILABLE", context === "passkey"
      ? "Passkey sign-in is temporarily unavailable. Please use your password and try again later."
      : "The authentication service is temporarily unavailable. Please try again shortly.")
  }
  return new AuthError("UNKNOWN_ERROR", fallback)
}

function authError(error: unknown, fallback: string) {
  if (error instanceof AuthError) return error
  if (error instanceof Error && error.name === "TimeoutError") {
    return new AuthError("NETWORK_TIMEOUT", "The request timed out. Please try again.")
  }
  if (error instanceof TypeError) {
    return new AuthError("NETWORK_ERROR", "Could not connect to the server. Check your connection and try again.")
  }
  if (error instanceof Error && "status" in error && typeof error.status === "number") {
    const details = error as Error & { body?: unknown; retryAfter?: string | null }
    return authFailure(error.status, details.body, fallback, undefined, details.retryAfter)
  }
  return new AuthError("UNKNOWN_ERROR", fallback)
}

export async function authApiPost<T>(path: string, body: unknown, fallback: string): Promise<T> {
  try {
    return await api.post<T>(path, body, { signal: AbortSignal.timeout(10_000) })
  } catch (error) {
    throw authError(error, fallback)
  }
}

async function responseError(response: Response, fallback: string, context?: ErrorContext) {
  const body: unknown = await response.json().catch(() => null)
  return authFailure(response.status, body, fallback, context, response.headers?.get?.("Retry-After"))
}

export function createAuthService(dispatch: Dispatch<AuthAction>) {
  function applyAuthResult(data: AuthSuccessResponse) {
    const onboardingCompleted = data.user?.onboarding_completed
    clearApiCache()
    safeStorage.setItem(STORAGE_KEY, data.accessToken)
    if (data.passkey_enrollment_available === true) {
      safeStorage.setItem(PASSKEY_PROMPT_PENDING_KEY, "true")
    } else {
      safeStorage.removeItem(PASSKEY_PROMPT_PENDING_KEY)
    }
    dispatch({
      type: "AUTH_SUCCESS",
      payload: {
        accessToken: data.accessToken,
        userId: data.user?.id ?? (data as any).userId ?? "user-1",
        role: (data.user?.role as UserRole) ?? ((data as any).role as UserRole) ?? "member",
        name: data.user?.name ?? null,
        email: data.user?.email ?? null,
        ...(data.user?.username !== undefined && { username: data.user.username }),
        ...(onboardingCompleted !== undefined && { onboardingCompleted }),
      },
    })
    return { onboardingCompleted }
  }

  async function loginWithPasskey(useBrowserAutofill = false) {
    if (!browserSupportsWebAuthn()) throw new AuthError("UNKNOWN_ERROR", "Passkeys are not supported by this browser.")
    const optionsResponse = await fetchWithTimeout(`${API_BASE_URL}/auth/passkey/login/options`, { method: "POST", headers: { "Content-Type": "application/json" } }, 10_000)
    if (!optionsResponse.ok) throw await responseError(optionsResponse, "Could not start passkey sign-in. Please try again.", "passkey")
    const optionsData = unwrap(await optionsResponse.json() as ApiEnvelope<{ challengeId: string; options: PublicKeyCredentialRequestOptionsJSON }>)
    const response = await startAuthentication({ optionsJSON: optionsData.options, useBrowserAutofill })
    const verifyResponse = await fetchWithTimeout(`${API_BASE_URL}/auth/passkey/login/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId: optionsData.challengeId, response }),
    }, 10_000)
    if (!verifyResponse.ok) throw await responseError(verifyResponse, "Passkey sign-in could not be completed. Please try again.", "passkey")
    return applyAuthResult(unwrap(await verifyResponse.json() as ApiEnvelope<AuthSuccessResponse>))
  }

  async function listPasskeys() {
    return api.get<PasskeySummary[]>("/auth/passkey", { noCache: true })
  }

  async function registerPasskey(label?: string, currentPassword?: string) {
    const options = await authApiPost<PublicKeyCredentialCreationOptionsJSON>("/auth/passkey/register/options", { currentPassword }, "Could not start passkey setup. Please try again.")
    const response = await (await import("@simplewebauthn/browser")).startRegistration({ optionsJSON: options })
    return authApiPost<PasskeySummary>("/auth/passkey/register/verify", { response, label }, "Could not verify the new passkey. Please try again.")
  }

  async function deletePasskey(id: string) {
    return api.delete(`/auth/passkey/${encodeURIComponent(id)}`)
  }
  async function postAuth(path: string, body: unknown, fallback: string, context?: ErrorContext) {
    const response = await fetchWithTimeout(`${API_BASE_URL}/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, 10_000)
    if (!response.ok) throw await responseError(response, fallback, context)
    return response.json().catch(() => { throw new AuthError("UNKNOWN_ERROR", fallback) })
  }

  async function login(identifier: string, password: string) {
    const data = unwrap<AuthSuccessResponse>(await postAuth(
      "/login", { identifier, password }, "Could not sign in. Please try again.", "login"
    ))
    return applyAuthResult(data)
  }

  async function requestRegisterOtp(email: string, password: string, name?: string) {
    return postAuth("/register-request", {
      email, password, name: name?.trim() || email.split("@")[0],
    }, "Could not send the verification code. Please try again.", "register")
  }

  async function verifyRegisterOtp(email: string, otp: string) {
    const data = unwrap<AuthSuccessResponse>(await postAuth(
      "/register-verify-otp", { email, otp }, "Could not verify the code. Please try again."
    ))
    applyAuthResult(data)
  }

  async function resendRegisterOtp(email: string) {
    return postAuth("/resend-otp", { email }, "Could not resend the code. Please try again.")
  }

  // ── register ───────────────────────────────────────────────────────────────
  /**
   * POST /auth/register with a 10 000 ms timeout.
   * On success: stores token in localStorage and dispatches AUTH_SUCCESS.
   * On 409: throws AuthError("EMAIL_ALREADY_EXISTS").
   * On other errors: throws AuthError("UNKNOWN_ERROR").
   *
   * Requirements: 4.1, 7.2, 7.3, 7.4
   */
  async function register(
    email: string,
    password: string,
    name?: string
  ): Promise<void> {
    let response: Response

    try {
      response = await fetchWithTimeout(
        `${API_BASE_URL}/auth/register`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
            name: name?.trim() || email.split("@")[0],
          }),
        },
        10_000
      )
    } catch (error) {
      if (error instanceof AuthError) throw error
      throw new AuthError(
        "UNKNOWN_ERROR",
        "An unexpected error occurred. Please try again in a moment."
      )
    }

    if (response.ok) {
      const data = unwrap(
        (await response.json()) as ApiEnvelope<AuthSuccessResponse>
      )
      clearApiCache()
      safeStorage.setItem(STORAGE_KEY, data.accessToken)
      dispatch({
        type: "AUTH_SUCCESS",
        payload: {
          accessToken: data.accessToken,
          userId: data.user?.id ?? (data as any).userId ?? "user-1",
          role:
            (data.user?.role as UserRole) ??
            ((data as any).role as UserRole) ??
            "member",
          name: data.user?.name ?? null,
          email: data.user?.email ?? null,
          ...(data.user?.username !== undefined && {
            username: data.user.username,
          }),
        },
      })
      return
    }

    if (response.status === 409) {
      throw new AuthError(
        "EMAIL_ALREADY_EXISTS",
        "Email is already registered. Please sign in or use a different email."
      )
    }

    throw new AuthError(
      "UNKNOWN_ERROR",
      "An unexpected error occurred. Please try again in a moment."
    )
  }

  // ── verifyToken ────────────────────────────────────────────────────────────
  /**
   * GET /auth/verify with a 3 000 ms timeout.
   * On 200: returns verified user payload (caller updates state to authenticated).
   * On 401 / 403: throws AuthError("INVALID_CREDENTIALS") so caller can clean up.
   *
   * Requirements: 4.3, 4.4, 4.5, 4.7
   */
  async function verifyToken(token: string): Promise<VerifyUserResponse | null> {
    let response: Response

    try {
      response = await fetchWithTimeout(
        `${API_BASE_URL}/auth/verify`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        },
        3_000
      )
    } catch (error) {
      // NETWORK_TIMEOUT propagates as-is; other errors become UNKNOWN_ERROR
      if (error instanceof AuthError) throw error
      throw new AuthError(
        "UNKNOWN_ERROR",
        "An unexpected error occurred. Please try again in a moment."
      )
    }

    if (response.ok) {
      try {
        const body = (await response.json()) as any
        const data = body && typeof body === "object" && "data" in body ? body.data : body
        return data ?? null
      } catch {
        return null
      }
    }

    if (response.status === 401 || response.status === 403) {
      throw new AuthError(
        "INVALID_CREDENTIALS",
        "Invalid session. Please sign in again."
      )
    }

    throw new AuthError(
      "UNKNOWN_ERROR",
      "An unexpected error occurred. Please try again in a moment."
    )
  }

  // ── refreshSession ─────────────────────────────────────────────────────────
  /**
   * POST /auth/refresh — Delegates to the unified cross-tab refresh coordinator.
   */
  async function refreshSession(): Promise<{
    accessToken: string
    user: VerifyUserResponse | null
    reusedExisting?: boolean
  } | null> {
    const res = await coordinatedRefreshSession({
      observedToken: safeStorage.getItem(STORAGE_KEY),
    })
    if (!res.ok) return null
    return {
      accessToken: res.accessToken,
      user: res.user,
      reusedExisting: res.reusedExisting,
    }
  }

  // ── logout ─────────────────────────────────────────────────────────────────
  /**
   * Clears the stored token, notifies backend & sibling tabs, and dispatches AUTH_LOGOUT.
   *
   * Requirements: 4.6
   */
  function logout(): Promise<void> {
    const token = safeStorage.getItem(STORAGE_KEY)
    clearApiCache()
    safeStorage.removeItem(STORAGE_KEY)
    safeStorage.removeItem(PASSKEY_PROMPT_PENDING_KEY)
    broadcastLogout()
    dispatch({ type: "AUTH_LOGOUT" })
    try {
      const request = fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        credentials: "include",
        keepalive: true,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          "Content-Type": "application/json",
          "X-Requested-With": "fetch",
        },
      }).catch(() => {})
      return Promise.race([
        request.then(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 800)),
      ])
    } catch {
      return Promise.resolve()
    }
  }

  return {
    login,
    loginWithPasskey,
    listPasskeys,
    registerPasskey,
    deletePasskey,
    register,
    requestRegisterOtp,
    verifyRegisterOtp,
    resendRegisterOtp,
    verifyToken,
    refreshSession,
    logout,
  }
}

// ─── Type alias for the service instance ──────────────────────────────────────

export type AuthService = ReturnType<typeof createAuthService>
