import { describe, expect, test } from "bun:test"
import { consumePasskeyChallenge, savePasskeyChallenge } from "../internal/passkeyStore"
import { allowPasskeyEnrollment, generatePasskeyRegistrationOptions } from "../internal/passkeyService"
import { authModels } from "../models"
import { hashPassword } from "../../../lib/password"

describe("passkey challenge store", () => {
  test("enrollment requires a password or a single-use grant bound to the login session", async () => {
    const userId = crypto.randomUUID()
    const accessToken = crypto.randomUUID()
    const refreshToken = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex")
    const password = "a-current-password"
    const passwordHash = await hashPassword(password)
    const original = {
      getPasskeyUser: authModels.getPasskeyUser,
      countPasskeys: authModels.countPasskeys,
      getPasskeyCredentials: authModels.getPasskeyCredentials,
    }
    authModels.getPasskeyUser = async () => ({
      id: userId,
      name: "Passkey Member",
      username: null,
      userNumber: null,
      email: null,
      profile: null,
      role: "member",
      onboardingCompleted: true,
      isClaimed: true,
      password: passwordHash,
      passwordChangedAt: null,
    })
    authModels.countPasskeys = async () => 0
    authModels.getPasskeyCredentials = async () => []
    try {
      await allowPasskeyEnrollment(accessToken, refreshToken, null)
      await expect(generatePasskeyRegistrationOptions(userId, accessToken))
        .rejects.toMatchObject({ code: "PASSKEY_REAUTH_REQUIRED" })
      await expect(generatePasskeyRegistrationOptions(userId, crypto.randomUUID(), undefined, refreshToken))
        .rejects.toMatchObject({ code: "PASSKEY_REAUTH_REQUIRED" })
      await expect(generatePasskeyRegistrationOptions(userId, accessToken, undefined, refreshToken))
        .resolves.toHaveProperty("challenge")
      // Retrying options within the 120s post-login grant window succeeds if verification hasn't completed yet
      await expect(generatePasskeyRegistrationOptions(userId, accessToken, undefined, refreshToken))
        .resolves.toHaveProperty("challenge")
      await expect(generatePasskeyRegistrationOptions(userId, accessToken, password))
        .resolves.toHaveProperty("challenge")
    } finally {
      Object.assign(authModels, original)
    }
  })
  test("consumes a challenge only once", async () => {
    const key = `test:passkey:${crypto.randomUUID()}`
    await savePasskeyChallenge(key, "challenge-value")
    expect(await consumePasskeyChallenge(key)).toBe("challenge-value")
    expect(await consumePasskeyChallenge(key)).toBeNull()
  })

  test("expires challenges", async () => {
    const key = `test:passkey:${crypto.randomUUID()}`
    await savePasskeyChallenge(key, "expired", 1)
    await new Promise((resolve) => setTimeout(resolve, 1_050))
    expect(await consumePasskeyChallenge(key)).toBeNull()
  })
})
