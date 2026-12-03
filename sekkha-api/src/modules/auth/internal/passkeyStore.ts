import { randomUUID } from "node:crypto"
import { canUseRedisStore, redis } from "../../../lib/redis"
import { AppError } from "../../../lib/AppError"

const challenges = new Map<string, { challenge: string; expiresAt: number }>()
const TTL_SECONDS = 300
const consumeScript = "local value = redis.call('GET', KEYS[1]); if value then redis.call('DEL', KEYS[1]); end; return value"

function requireSharedStore() {
  const useRedis = canUseRedisStore()
  if (process.env.NODE_ENV === "production" && !useRedis) {
    throw new AppError("Passkey service temporarily unavailable", 503, "PASSKEY_STORE_UNAVAILABLE")
  }
  return useRedis
}

export async function savePasskeyChallenge(key: string, challenge: string, ttlSeconds = TTL_SECONDS) {
  if (requireSharedStore()) {
    await redis.set(key, challenge, "EX", ttlSeconds)
    return
  }
  const entry = { challenge, expiresAt: Date.now() + ttlSeconds * 1000 }
  challenges.set(key, entry)
  setTimeout(() => {
    if (challenges.get(key) === entry) challenges.delete(key)
  }, ttlSeconds * 1000).unref()
}

export async function readPasskeyChallenge(key: string): Promise<string | null> {
  if (requireSharedStore()) {
    const value = await redis.get(key)
    return typeof value === "string" ? value : null
  }
  const entry = challenges.get(key)
  if (!entry || entry.expiresAt <= Date.now()) {
    challenges.delete(key)
    return null
  }
  return entry.challenge
}

export async function consumePasskeyChallenge(key: string): Promise<string | null> {
  if (requireSharedStore()) {
    const value = await redis.eval(consumeScript, 1, key)
    return typeof value === "string" ? value : null
  }
  const entry = challenges.get(key)
  challenges.delete(key)
  return entry && entry.expiresAt > Date.now() ? entry.challenge : null
}

export function newPasskeyChallengeId() {
  return randomUUID()
}
