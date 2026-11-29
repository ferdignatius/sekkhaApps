// Feature: auth-flow
// Reducer, action types, state types, and AuthError class for the auth feature.

// ─── Status & State ────────────────────────────────────────────────────────────

export type AuthStatus = "loading" | "authenticated" | "unauthenticated"

// Role mirrors the API contract: member | activist | organizer | admin
export type UserRole = "member" | "activist" | "organizer" | "admin"

export interface AuthState {
  status: AuthStatus
  accessToken: string | null
  userId: string | null
  role: UserRole | null
  name: string | null
  username?: string | null
  email: string | null
  onboardingCompleted: boolean | null
}

export const initialAuthState: AuthState = {
  status: "loading",
  accessToken: null,
  userId: null,
  role: null,
  name: null,
  username: null,
  email: null,
  onboardingCompleted: null,
}

// ─── Actions ───────────────────────────────────────────────────────────────────

export type AuthAction =
  | { type: "AUTH_LOADING" }
  | {
      type: "AUTH_SUCCESS"
      payload: {
        accessToken: string
        userId: string | null
        role: UserRole | null
        name?: string | null
        username?: string | null
        email?: string | null
        onboardingCompleted?: boolean
      }
    }
  | {
      type: "AUTH_UPDATE_USER"
      payload: Partial<{
        userId: string | null
        name: string | null
        username?: string | null
        role: UserRole
        email: string | null
        onboardingCompleted: boolean | null
      }>
    }
  | { type: "AUTH_LOGOUT" }
  | { type: "AUTH_VERIFY_FAILED" }

// ─── Reducer ───────────────────────────────────────────────────────────────────

export function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case "AUTH_LOADING":
      return {
        ...state,
        status: "loading",
      }

    case "AUTH_SUCCESS":
      return {
        status: "authenticated",
        accessToken: action.payload.accessToken,
        userId: action.payload.userId,
        role: action.payload.role,
        name: action.payload.name ?? state.name,
        username: action.payload.username ?? state.username,
        email: action.payload.email ?? state.email,
        onboardingCompleted:
          action.payload.onboardingCompleted ?? state.onboardingCompleted,
      }

    case "AUTH_UPDATE_USER":
      return {
        ...state,
        userId:
          action.payload.userId !== undefined
            ? action.payload.userId
            : state.userId,
        name:
          action.payload.name !== undefined ? action.payload.name : state.name,
        username:
          action.payload.username !== undefined
            ? action.payload.username
            : state.username,
        role:
          action.payload.role !== undefined ? action.payload.role : state.role,
        email:
          action.payload.email !== undefined
            ? action.payload.email
            : state.email,
        onboardingCompleted:
          action.payload.onboardingCompleted !== undefined
            ? action.payload.onboardingCompleted
            : state.onboardingCompleted,
      }

    case "AUTH_LOGOUT":
      return {
        status: "unauthenticated",
        accessToken: null,
        userId: null,
        role: null,
        name: null,
        username: null,
        email: null,
        onboardingCompleted: null,
      }

    case "AUTH_VERIFY_FAILED":
      return {
        status: "unauthenticated",
        accessToken: null,
        userId: null,
        role: null,
        name: null,
        username: null,
        email: null,
        onboardingCompleted: null,
      }

    default: {
      // Exhaustive check — TypeScript will error if a case is missing
      const _exhaustive: never = action
      return _exhaustive
    }
  }
}

// ─── AuthError ─────────────────────────────────────────────────────────────────

export type AuthErrorCode =
  | "EMAIL_ALREADY_EXISTS"
  | "INVALID_CREDENTIALS"
  | "NETWORK_TIMEOUT"
  | "NETWORK_ERROR"
  | "RATE_LIMITED"
  | "SERVER_UNAVAILABLE"
  | "EMAIL_SEND_FAILED"
  | "REQUEST_BLOCKED"
  | "VALIDATION_ERROR"
  | "OTP_INVALID"
  | "OTP_LOCKED"
  | "REGISTRATION_EXPIRED"
  | "RESET_EXPIRED"
  | "PASSKEY_EXPIRED"
  | "PASSKEY_REAUTH_REQUIRED"
  | "PASSKEY_PASSWORD_INVALID"
  | "PASSKEY_LIMIT_REACHED"
  | "PASSKEY_ALREADY_REGISTERED"
  | "OAUTH_CANCELLED"
  | "OAUTH_FAILED"
  | "UNKNOWN_ERROR"

export class AuthError extends Error {
  readonly code: AuthErrorCode

  constructor(
    code: AuthErrorCode,
    message: string,
    readonly retryAfterSeconds?: number,
    readonly fields?: Record<string, string>
  ) {
    super(message)
    this.code = code
    this.name = "AuthError"

    // Restore correct prototype chain when targeting ES5 or older
    Object.setPrototypeOf(this, new.target.prototype)
  }
}
