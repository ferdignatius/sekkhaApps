// Feature: auth-flow
// Unit tests for authService — covers login, register, verifyToken, logout,
// including success paths, error codes, and network timeout behaviour.
// Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { createAuthService, STORAGE_KEY } from "../api/authService"
import { AuthError } from "../context/authReducer"
import type { AuthAction } from "../context/authReducer"
import * as fc from "fast-check"
import { startAuthentication } from "@simplewebauthn/browser"

vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => true,
  startAuthentication: vi.fn().mockResolvedValue({ id: "credential-id", response: {} }),
}))

// ─── Property 5: Token Round-Trip ke localStorage ─────────────────────────────
// Feature: auth-flow, Property 5: Token Round-Trip ke localStorage
// Validates: Requirements 4.1, 4.2


// ─── Helpers ───────────────────────────────────────────────────────────────────

/** Build a minimal Response-like object that fetch would return. */
function makeFetchResponse(
  status: number,
  body: unknown = {},
  ok?: boolean
): Response {
  return {
    ok: ok ?? (status >= 200 && status < 300),
    status,
    json: () => Promise.resolve(body),
  } as Response
}

// ─── Setup / Teardown ─────────────────────────────────────────────────────────

let dispatch: ReturnType<typeof vi.fn>
let service: ReturnType<typeof createAuthService>

beforeEach(() => {
  dispatch = vi.fn()
  service = createAuthService(dispatch as any)
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

// ─── login — success ──────────────────────────────────────────────────────────

describe("authService.login — success", () => {
  it("stores the access token in localStorage", async () => {
    // Requirements: 4.2
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          makeFetchResponse(200, { accessToken: "tok-abc", userId: "user-1" })
        )
    )

    await service.login("user@example.com", "password123")

    expect(localStorage.getItem(STORAGE_KEY)).toBe("tok-abc")
  })

  it("dispatches AUTH_SUCCESS with the token and userId", async () => {
    // Requirements: 4.2
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          makeFetchResponse(200, { accessToken: "tok-abc", userId: "user-1" })
        )
    )

    await service.login("user@example.com", "password123")

    expect(dispatch).toHaveBeenCalledOnce()
    expect(dispatch).toHaveBeenCalledWith<[AuthAction]>({
      type: "AUTH_SUCCESS",
      payload: {
        accessToken: "tok-abc",
        userId: "user-1",
        role: "member",
        name: null,
        email: null,
      },
    })
  })
})

// ─── login — 401 ─────────────────────────────────────────────────────────────

describe("authService.login — 401", () => {
  it("throws AuthError with code INVALID_CREDENTIALS", async () => {
    // Requirements: 4.2
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeFetchResponse(401, {}))
    )

    await expect(
      service.login("wrong@example.com", "badpass")
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.code === "INVALID_CREDENTIALS"
    )
  })

  it("does not dispatch any action on 401", async () => {
    // Requirements: 4.2
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeFetchResponse(401, {}))
    )

    await service.login("wrong@example.com", "badpass").catch(() => {
      /* swallow */
    })

    expect(dispatch).not.toHaveBeenCalled()
  })
})

// ─── register — success ───────────────────────────────────────────────────────

describe("authService.register — success", () => {
  it("stores the access token in localStorage", async () => {
    // Requirements: 4.1
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          makeFetchResponse(200, { accessToken: "reg-tok", userId: "user-2" })
        )
    )

    await service.register("new@example.com", "securePass1")

    expect(localStorage.getItem(STORAGE_KEY)).toBe("reg-tok")
  })

  it("dispatches AUTH_SUCCESS with the token and userId", async () => {
    // Requirements: 4.1
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          makeFetchResponse(200, { accessToken: "reg-tok", userId: "user-2" })
        )
    )

    await service.register("new@example.com", "securePass1")

    expect(dispatch).toHaveBeenCalledOnce()
    expect(dispatch).toHaveBeenCalledWith<[AuthAction]>({
      type: "AUTH_SUCCESS",
      payload: {
        accessToken: "reg-tok",
        userId: "user-2",
        role: "member",
        name: null,
        email: null,
      },
    })
  })
})

// ─── register — 409 ──────────────────────────────────────────────────────────

describe("authService.register — 409", () => {
  it("throws AuthError with code EMAIL_ALREADY_EXISTS", async () => {
    // Requirements: 4.1
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeFetchResponse(409, {}))
    )

    await expect(
      service.register("taken@example.com", "password123")
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.code === "EMAIL_ALREADY_EXISTS"
    )
  })

  it("does not dispatch any action on 409", async () => {
    // Requirements: 4.1
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeFetchResponse(409, {}))
    )

    await service.register("taken@example.com", "password123").catch(() => {
      /* swallow */
    })

    expect(dispatch).not.toHaveBeenCalled()
  })
})

// ─── requestRegisterOtp ──────────────────────────────────────────────────────

describe("authService.requestRegisterOtp", () => {
  it("resolves successfully when response is ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeFetchResponse(200, {
          success: true,
          message: "OTP sent successfully",
        })
      )
    )

    const res = await service.requestRegisterOtp(
      "new@example.com",
      "password123",
      "New User"
    )

    expect(res).toEqual({
      success: true,
      message: "OTP sent successfully",
    })
  })

  it("throws AuthError with code EMAIL_ALREADY_EXISTS and English message on 409", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeFetchResponse(409, {}))
    )

    await expect(
      service.requestRegisterOtp("taken@example.com", "password123")
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError &&
        err.code === "EMAIL_ALREADY_EXISTS" &&
        err.message ===
          "Email is already registered. Please sign in or use a different email."
    )
  })

  it("shows safe service feedback for a server failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeFetchResponse(500, {
          error: "Internal server error",
        })
      )
    )

    await expect(
      service.requestRegisterOtp("new@example.com", "password123")
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError &&
        err.code === "SERVER_UNAVAILABLE" &&
        err.message === "The authentication service is temporarily unavailable. Please try again shortly."
    )
  })
})

// ─── verifyToken — 200 ───────────────────────────────────────────────────────

describe("authService.verifyToken — 200", () => {
  it("resolves without throwing and returns user payload", async () => {
    // Requirements: 4.3, 4.4
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeFetchResponse(200, { data: { id: "user-1", name: "User" } })
      )
    )

    await expect(service.verifyToken("valid-token")).resolves.toEqual({
      id: "user-1",
      name: "User",
    })
  })

  it("does not dispatch any action on successful verify", async () => {
    // Requirements: 4.3
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        makeFetchResponse(200, { data: { id: "user-1", name: "User" } })
      )
    )

    await service.verifyToken("valid-token")

    expect(dispatch).not.toHaveBeenCalled()
  })
})

// ─── verifyToken — 401 ───────────────────────────────────────────────────────

describe("authService.verifyToken — 401", () => {
  it("throws AuthError with code INVALID_CREDENTIALS", async () => {
    // Requirements: 4.5
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(makeFetchResponse(401, {}))
    )

    await expect(service.verifyToken("expired-token")).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.code === "INVALID_CREDENTIALS"
    )
  })
})

// ─── verifyToken — network timeout (3000 ms) ─────────────────────────────────

describe("authService.verifyToken — network timeout", () => {
  it("throws AuthError with code NETWORK_TIMEOUT when request times out after 3000ms", async () => {
    // Requirements: 4.7
    vi.useFakeTimers()

    // fetch never resolves; abort signal fires after 3000ms
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(
        (_url: string, opts: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            opts?.signal?.addEventListener("abort", () =>
              reject(
                Object.assign(new Error("AbortError"), { name: "AbortError" })
              )
            )
          })
      )
    )

    const verifyPromise = service.verifyToken("some-token")

    // Advance time past the 3000ms timeout used by verifyToken
    vi.advanceTimersByTime(3500)

    await expect(verifyPromise).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.code === "NETWORK_TIMEOUT"
    )

    vi.useRealTimers()
  })
})

// ─── logout ───────────────────────────────────────────────────────────────────

describe("authService.logout", () => {
  it("removes sekkha_access_token from localStorage", () => {
    // Requirements: 4.6
    localStorage.setItem(STORAGE_KEY, "some-token")

    service.logout()

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it("dispatches AUTH_LOGOUT", () => {
    // Requirements: 4.6
    service.logout()

    expect(dispatch).toHaveBeenCalledOnce()
    expect(dispatch).toHaveBeenCalledWith<[AuthAction]>({ type: "AUTH_LOGOUT" })
  })

  it("does not dispatch AUTH_SUCCESS or AUTH_LOADING", () => {
    // Requirements: 4.6
    service.logout()

    const call = (dispatch as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as AuthAction
    expect(call.type).toBe("AUTH_LOGOUT")
  })
})

describe("Property 5 — Token Round-Trip ke localStorage", () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it("login: localStorage[STORAGE_KEY] identik dengan accessToken dari respons backend", async () => {
    // Validates: Requirements 4.2
    await fc.assert(
      fc.asyncProperty(fc.string({ minLength: 1 }), async (accessToken) => {
        localStorage.clear()
        const localDispatch = vi.fn()
        const localService = createAuthService(localDispatch)

        vi.stubGlobal(
          "fetch",
          vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ accessToken, userId: "user-prop5" }),
          } as Response)
        )

        await localService.login("test@example.com", "password123")

        const stored = localStorage.getItem(STORAGE_KEY)
        vi.restoreAllMocks()
        return stored === accessToken
      }),
      { numRuns: 100 }
    )
  })

  it("register: localStorage[STORAGE_KEY] identik dengan accessToken dari respons backend", async () => {
    // Validates: Requirements 4.1
    await fc.assert(
      fc.asyncProperty(fc.string({ minLength: 1 }), async (accessToken) => {
        localStorage.clear()
        const localDispatch = vi.fn()
        const localService = createAuthService(localDispatch)

        vi.stubGlobal(
          "fetch",
          vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ accessToken, userId: "user-prop5" }),
          } as Response)
        )

        await localService.register("new@example.com", "password123")

        const stored = localStorage.getItem(STORAGE_KEY)
        vi.restoreAllMocks()
        return stored === accessToken
      }),
      { numRuns: 100 }
    )
  })
})


describe("passkey enrollment after signup", () => {
  it("queues the prompt after OTP verification when the server grants enrollment", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(makeFetchResponse(201, {
      status: "success", code: 201, message: "Registered",
      data: { accessToken: "signup-token", user: { id: "new-member" }, passkey_enrollment_available: true },
    })))

    await service.verifyRegisterOtp("member@gmail.com", "123456")

    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "AUTH_SUCCESS" }))
    expect(localStorage.getItem("sekkha:passkey-prompt-pending")).toBe("true")
  })
})

describe("auth rate-limit feedback", () => {
  it("shows how long to wait after the server limits password sign-in", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ status: "fail", code: 429, message: "Limited", data: null }),
      { status: 429, headers: { "Retry-After": "45" } }
    )))

    await expect(service.login("member@gmail.com", "password123")).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfterSeconds: 45,
      message: "Too many attempts. Try again in 45 seconds.",
    })
  })
})

describe("authService.loginWithPasskey", () => {
  it("uses a safe, specific message when passkey verification is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(makeFetchResponse(200, { status: "success", code: 200, message: "ok", data: { challengeId: "challenge-1", options: { challenge: "challenge" } } }))
      .mockResolvedValueOnce(makeFetchResponse(401, { status: "fail", code: 401, message: "Passkey could not be verified", data: { error_code: "INVALID_CREDENTIALS" } })));

    await expect(service.loginWithPasskey()).rejects.toThrow(
      "This passkey couldn't be verified. It may have been removed or isn't available on this device. Try another passkey or use your password."
    );
  });

  it("explains when the passkey challenge expires", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(makeFetchResponse(200, { status: "success", code: 200, message: "ok", data: { challengeId: "challenge-1", options: { challenge: "challenge" } } }))
      .mockResolvedValueOnce(makeFetchResponse(400, { status: "fail", code: 400, message: "Expired", data: { error_code: "PASSKEY_CHALLENGE_EXPIRED" } })));

    await expect(service.loginWithPasskey()).rejects.toThrow("Passkey sign-in timed out. Please try again.");
  });


  it("verifies a discoverable credential and updates auth state", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(makeFetchResponse(200, { status: "success", code: 200, message: "ok", data: { challengeId: "challenge-1", options: { challenge: "challenge" } } }))
      .mockResolvedValueOnce(makeFetchResponse(200, { status: "success", code: 200, message: "ok", data: { accessToken: "passkey-token", user: { id: "usr-1", email: "member@gmail.com", name: "Member", role: "member", onboarding_completed: true } } })))

    await expect(service.loginWithPasskey()).resolves.toEqual({ onboardingCompleted: true })
    expect(startAuthentication).toHaveBeenCalledWith({ optionsJSON: { challenge: "challenge" }, useBrowserAutofill: false })
    expect(localStorage.getItem(STORAGE_KEY)).toBe("passkey-token")
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "AUTH_SUCCESS" }))
  })
})
