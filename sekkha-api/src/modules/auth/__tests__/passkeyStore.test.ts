import { describe, expect, test } from "bun:test"
import { consumePasskeyChallenge, savePasskeyChallenge } from "../internal/passkeyStore"

describe("passkey challenge store", () => {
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
