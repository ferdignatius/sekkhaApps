import crypto from "crypto"
import { canUseRedisStore, redis } from "../../../lib/redis"
import { AppError } from "../../../lib/AppError"

export interface RegistrationOtpPayload {
  otpHashed: string
  email: string
  passwordHash: string
  name: string
  username?: string | null
  createdAt: number
}

export interface RecoveryBinding {
  userId: string
  emailBindex: string
  emailVerifiedAtMs: number
  passwordVersion: number | null
}

export interface ForgotPasswordOtpPayload extends RecoveryBinding {
  otpHashed: string
  email: string
  name: string
  createdAt: number
}

const memoryStore = new Map<string, { payload: RegistrationOtpPayload; timer: NodeJS.Timeout; attempts: number }>()
const forgotMemoryStore = new Map<string, { payload: ForgotPasswordOtpPayload; timer: NodeJS.Timeout; attempts: number }>()
const resetTokenStore = new Map<string, RecoveryBinding & { tokenHashed: string; timer: NodeJS.Timeout }>()

const OTP_TTL_SECONDS = 600 // 10 minutes
const RESET_TOKEN_TTL_SECONDS = 600 // 10 minutes
export const MAX_OTP_ATTEMPTS = 5
export const OTP_RESEND_COOLDOWN_MS = 60_000

const CONSUME_OTP_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return nil end
local entry = cjson.decode(raw)
if entry.otpHashed == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return raw
end
entry.attempts = (entry.attempts or 0) + 1
if entry.attempts >= tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
  return "__LOCKED__"
end
redis.call('SET', KEYS[1], cjson.encode(entry), 'KEEPTTL')
return "__MISMATCH__"
`

function useRedis() {
  if (canUseRedisStore()) return true
  if (process.env.NODE_ENV === "production") {
    throw new AppError("Verification temporarily unavailable", 503, "OTP_STORE_UNAVAILABLE")
  }
  return false
}

function rethrowInProduction(error: unknown) {
  if (process.env.NODE_ENV === "production") throw error
}

const CONSUME_RESET_TOKEN_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return nil end
local expected = ARGV[1]
local marker = '"tokenHashed":"' .. expected .. '"'
if string.find(raw, marker, 1, true) then
  redis.call('DEL', KEYS[1])
  return raw
end
return "__MISMATCH__"
`

function clearMemoryEntry<T extends { timer: NodeJS.Timeout }>(
  store: Map<string, T>,
  key: string
): void {
  const existing = store.get(key)
  if (existing?.timer) {
    clearTimeout(existing.timer)
  }
  store.delete(key)
}

export function hashOtp(otp: string): string {
  return crypto.createHash("sha256").update(otp.trim()).digest("hex")
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8")
  const bufB = Buffer.from(b, "utf8")
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function timingSafeEqualOtpHash(expectedHash: string, inputOtp: string): boolean {
  return timingSafeEqualHex(expectedHash, hashOtp(inputOtp))
}

async function consumeOtp<T>(key: string, otp: string): Promise<T | false | "__LOCKED__" | null> {
  if (useRedis()) {
    try {
      const raw = (await redis.eval(CONSUME_OTP_SCRIPT, 1, key, hashOtp(otp), MAX_OTP_ATTEMPTS)) as string | null
      if (raw === "__LOCKED__") return raw
      if (raw === "__MISMATCH__") return false
      if (typeof raw === "string") return JSON.parse(raw) as T
      return null
    } catch (error) {
      rethrowInProduction(error)
      return null
    }
  }

  const isRegister = key.startsWith("otp:v2:register:")
  const email = key.replace(/^otp:v2:(register|forgot):/, "")
  const item = isRegister ? memoryStore.get(email) : forgotMemoryStore.get(email)
  if (!item) return null

  if (timingSafeEqualOtpHash(item.payload.otpHashed, otp)) {
    clearTimeout(item.timer)
    if (isRegister) {
      memoryStore.delete(email)
    } else {
      forgotMemoryStore.delete(email)
    }
    return item.payload as T
  }

  if (++item.attempts < MAX_OTP_ATTEMPTS) return false
  clearTimeout(item.timer)
  if (isRegister) memoryStore.delete(email)
  else forgotMemoryStore.delete(email)
  return "__LOCKED__"
}

export function consumeRegistrationOtp(email: string, otp: string) {
  return consumeOtp<RegistrationOtpPayload>(`otp:v2:register:${email.toLowerCase().trim()}`, otp)
}

export function consumeForgotPasswordOtp(email: string, otp: string) {
  return consumeOtp<ForgotPasswordOtpPayload>(`otp:v2:forgot:${email.toLowerCase().trim()}`, otp)
}

// ─── Registration OTP Store ──────────────────────────────────────────────────

export async function saveRegistrationOtp(
  email: string,
  payload: Omit<RegistrationOtpPayload, "otpHashed"> & { otp: string }
): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim()
  const key = `otp:v2:register:${normalizedEmail}`
  const otpHashed = hashOtp(payload.otp)

  const securePayload: RegistrationOtpPayload = {
    otpHashed,
    email: payload.email,
    passwordHash: payload.passwordHash,
    name: payload.name,
    username: payload.username,
    createdAt: payload.createdAt,
  }

  // 1. Try Redis
  try {
    if (useRedis()) {
      await redis.set(key, JSON.stringify(securePayload), "EX", OTP_TTL_SECONDS)
      clearMemoryEntry(memoryStore, normalizedEmail)
      return
    }
  } catch (error) {
    rethrowInProduction(error)
    // Non-blocking fallback to memory store
  }

  // 2. Memory Store fallback
  clearMemoryEntry(memoryStore, normalizedEmail)

  const timer = setTimeout(() => {
    memoryStore.delete(normalizedEmail)
  }, OTP_TTL_SECONDS * 1000)

  memoryStore.set(normalizedEmail, { payload: securePayload, timer, attempts: 0 })
}

export async function getRegistrationOtp(email: string): Promise<RegistrationOtpPayload | null> {
  const normalizedEmail = email.toLowerCase().trim()
  const key = `otp:v2:register:${normalizedEmail}`

  try {
    if (useRedis()) {
      const raw = await redis.get(key)
      return raw ? (JSON.parse(raw) as RegistrationOtpPayload) : null
    }
  } catch (error) {
    rethrowInProduction(error)
    // Fallback to memory store
  }

  const item = memoryStore.get(normalizedEmail)
  return item ? item.payload : null
}

export async function deleteRegistrationOtp(email: string): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim()
  const key = `otp:v2:register:${normalizedEmail}`

  try {
    if (useRedis()) {
      await redis.del(key)
    }
  } catch (error) {
    rethrowInProduction(error)
    // Ignore
  }

  const item = memoryStore.get(normalizedEmail)
  if (item?.timer) {
    clearTimeout(item.timer)
  }
  memoryStore.delete(normalizedEmail)
}

// ─── Forgot Password OTP Store ────────────────────────────────────────────────

export async function saveForgotPasswordOtp(
  email: string,
  payload: Omit<ForgotPasswordOtpPayload, "otpHashed"> & { otp: string }
): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim()
  const key = `otp:v2:forgot:${normalizedEmail}`
  const otpHashed = hashOtp(payload.otp)

  const securePayload: ForgotPasswordOtpPayload = {
    otpHashed,
    email: payload.email,
    userId: payload.userId,
    emailBindex: payload.emailBindex,
    emailVerifiedAtMs: payload.emailVerifiedAtMs,
    passwordVersion: payload.passwordVersion,
    name: payload.name,
    createdAt: payload.createdAt,
  }

  try {
    if (useRedis()) {
      await redis.set(key, JSON.stringify(securePayload), "EX", OTP_TTL_SECONDS)
      clearMemoryEntry(forgotMemoryStore, normalizedEmail)
      return
    }
  } catch (error) {
    rethrowInProduction(error)
    // Non-blocking fallback
  }

  clearMemoryEntry(forgotMemoryStore, normalizedEmail)

  const timer = setTimeout(() => {
    forgotMemoryStore.delete(normalizedEmail)
  }, OTP_TTL_SECONDS * 1000)

  forgotMemoryStore.set(normalizedEmail, { payload: securePayload, timer, attempts: 0 })
}

export async function getForgotPasswordOtp(email: string): Promise<ForgotPasswordOtpPayload | null> {
  const normalizedEmail = email.toLowerCase().trim()
  const key = `otp:v2:forgot:${normalizedEmail}`

  try {
    if (useRedis()) {
      const raw = await redis.get(key)
      return raw ? (JSON.parse(raw) as ForgotPasswordOtpPayload) : null
    }
  } catch (error) {
    rethrowInProduction(error)
    // Fallback
  }

  const item = forgotMemoryStore.get(normalizedEmail)
  return item ? item.payload : null
}

export async function deleteForgotPasswordOtp(email: string): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim()
  const key = `otp:v2:forgot:${normalizedEmail}`

  try {
    if (useRedis()) {
      await redis.del(key)
    }
  } catch (error) {
    rethrowInProduction(error)
    // Ignore
  }

  const item = forgotMemoryStore.get(normalizedEmail)
  if (item?.timer) {
    clearTimeout(item.timer)
  }
  forgotMemoryStore.delete(normalizedEmail)
}

// ─── Single-Use Password Reset Token Store ───────────────────────────────────

export async function savePasswordResetToken(email: string, binding: RecoveryBinding, token: string): Promise<void> {
  const normalizedEmail = email.toLowerCase().trim()
  const tokenHashed = hashOtp(token)
  const key = `auth:reset-token:v2:${normalizedEmail}`

  try {
    if (useRedis()) {
      await redis.set(key, JSON.stringify({ ...binding, tokenHashed }), "EX", RESET_TOKEN_TTL_SECONDS)
      clearMemoryEntry(resetTokenStore, normalizedEmail)
      return
    }
  } catch (error) {
    rethrowInProduction(error)
    // Fallback
  }

  clearMemoryEntry(resetTokenStore, normalizedEmail)
  const timer = setTimeout(() => {
    resetTokenStore.delete(normalizedEmail)
  }, RESET_TOKEN_TTL_SECONDS * 1000)

  resetTokenStore.set(normalizedEmail, { ...binding, tokenHashed, timer })
}

export async function verifyAndConsumePasswordResetToken(email: string, token: string): Promise<RecoveryBinding | null> {
  const normalizedEmail = email.toLowerCase().trim()
  const tokenHashed = hashOtp(token)
  const key = `auth:reset-token:v2:${normalizedEmail}`

  try {
    if (useRedis()) {
      const raw = (await redis.eval(
        CONSUME_RESET_TOKEN_SCRIPT,
        1,
        key,
        tokenHashed
      )) as string | null
      if (raw === "__MISMATCH__" || !raw) {
        return null
      }
      const parsed = JSON.parse(raw) as RecoveryBinding & { tokenHashed: string }
      if (timingSafeEqualHex(parsed.tokenHashed, tokenHashed)) {
        return parsed
      }
      return null
    }
  } catch (error) {
    rethrowInProduction(error)
    // Fallback
  }

  const item = resetTokenStore.get(normalizedEmail)
  if (item && timingSafeEqualHex(item.tokenHashed, tokenHashed)) {
    clearTimeout(item.timer)
    resetTokenStore.delete(normalizedEmail)
    return item
  }

  return null
}
