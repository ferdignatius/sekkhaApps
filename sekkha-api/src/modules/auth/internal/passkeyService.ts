import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server"
import { AppError } from "../../../lib/AppError"
import { auditLogger } from "../../../lib/auditLogger"
import * as repo from "../models"
import { issueAuthSessionForUser } from "../services"
import { consumePasskeyChallenge, newPasskeyChallengeId, savePasskeyChallenge } from "./passkeyStore"

const MAX_PASSKEYS_PER_USER = 10
const challengeKey = (kind: string, id: string) => `auth:passkey:${kind}:${id}`

function config() {
  const production = process.env.NODE_ENV === "production"
  const rpID = process.env.WEBAUTHN_RP_ID || (production ? "" : "localhost")
  const rpName = process.env.WEBAUTHN_RP_NAME || "Sekkha Apps"
  const expectedOrigin = (process.env.WEBAUTHN_ORIGIN || "http://localhost:3000").split(",").map((value) => value.trim()).filter(Boolean)
  const validOrigins = expectedOrigin.every((origin) => {
    try {
      const url = new URL(origin)
      return (!production || url.protocol === "https:") && (url.hostname === rpID || url.hostname.endsWith(`.${rpID}`))
    } catch { return false }
  })
  if (!rpID || !expectedOrigin.length || !validOrigins || (production && (!process.env.WEBAUTHN_RP_ID || !process.env.WEBAUTHN_ORIGIN))) {
    throw new AppError("Passkey service is not configured correctly", 503, "PASSKEY_CONFIG_INVALID")
  }
  return { rpID, rpName, expectedOrigin }
}

function assertCredentialResponse(response: { id: string }) {
  if (!response?.id || response.id.length > 2048) throw new AppError("Invalid passkey response", 400, "INVALID_PASSKEY_RESPONSE")
}

export async function generatePasskeyRegistrationOptions(userId: string) {
  const user = await repo.getPasskeyUser(userId)
  if (!user || !user.isClaimed) throw new AppError("Account cannot register passkeys", 403, "PASSKEY_ACCOUNT_INELIGIBLE")
  if (await repo.countPasskeys(userId) >= MAX_PASSKEYS_PER_USER) throw new AppError("Maximum number of passkeys reached", 409, "PASSKEY_LIMIT_REACHED")
  const { rpID, rpName } = config()
  const credentials = await repo.getPasskeyCredentials(userId)
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.username || user.id,
    userDisplayName: user.name,
    userID: Buffer.from(user.id) as unknown as Uint8Array<ArrayBuffer>,
    attestationType: "none",
    excludeCredentials: credentials.map(({ credentialId, transports }) => ({ id: credentialId, transports: transports as never })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  })
  await savePasskeyChallenge(challengeKey("register", userId), options.challenge)
  return options
}

export async function verifyPasskeyRegistration(userId: string, response: RegistrationResponseJSON, label?: string) {
  assertCredentialResponse(response)
  const expectedChallenge = await consumePasskeyChallenge(challengeKey("register", userId))
  if (!expectedChallenge) throw new AppError("Passkey registration expired; try again", 400, "PASSKEY_CHALLENGE_EXPIRED")
  const { rpID, expectedOrigin } = config()
  let verification
  try {
    verification = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID: rpID, requireUserVerification: true })
  } catch {
    throw new AppError("Passkey registration could not be verified", 400, "PASSKEY_VERIFICATION_FAILED")
  }
  if (!verification.verified || !verification.registrationInfo) throw new AppError("Passkey registration could not be verified", 400, "PASSKEY_VERIFICATION_FAILED")
  if (await repo.countPasskeys(userId) >= MAX_PASSKEYS_PER_USER) throw new AppError("Maximum number of passkeys reached", 409, "PASSKEY_LIMIT_REACHED")
  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo
  try {
    const saved = await repo.createPasskey({
      userId,
      credentialId: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      transports: credential.transports || [],
      label: label?.trim().slice(0, 80) || undefined,
    })
    auditLogger.log({ actorId: userId, action: "AUTH_PASSKEY_REGISTERED", status: "SUCCESS" })
    return { id: saved.id, label: saved.label, deviceType: saved.deviceType, backedUp: saved.backedUp, createdAt: saved.createdAt, lastUsedAt: saved.lastUsedAt }
  } catch (error: any) {
    if (error?.code === "P2002") throw new AppError("This passkey is already registered", 409, "PASSKEY_ALREADY_REGISTERED")
    throw error
  }
}

export async function generatePasskeyLoginOptions() {
  const { rpID } = config()
  const options = await generateAuthenticationOptions({ rpID, userVerification: "required" })
  const challengeId = newPasskeyChallengeId()
  await savePasskeyChallenge(challengeKey("login", challengeId), options.challenge)
  return { challengeId, options }
}

export async function verifyPasskeyLogin(challengeId: string, response: AuthenticationResponseJSON) {
  assertCredentialResponse(response)
  const expectedChallenge = await consumePasskeyChallenge(challengeKey("login", challengeId))
  if (!expectedChallenge) throw new AppError("Passkey sign-in expired; try again", 400, "PASSKEY_CHALLENGE_EXPIRED")
  const credential = await repo.findPasskeyByCredentialId(response.id)
  if (!credential || !credential.user || !credential.user.isClaimed || credential.user.anonymizedAt) {
    throw new AppError("Invalid passkey", 401, "INVALID_CREDENTIALS")
  }
  const { rpID, expectedOrigin } = config()
  let verification
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      credential: { id: credential.credentialId, publicKey: credential.publicKey as unknown as Uint8Array<ArrayBuffer>, counter: credential.counter, transports: credential.transports as never },
      requireUserVerification: true,
    })
  } catch {
    throw new AppError("Invalid passkey", 401, "INVALID_CREDENTIALS")
  }
  if (!verification.verified) throw new AppError("Invalid passkey", 401, "INVALID_CREDENTIALS")
  await repo.updatePasskeyUsage(credential.id, verification.authenticationInfo.newCounter)
  const user = await repo.getPasskeyUser(credential.userId)
  if (!user || !user.isClaimed) throw new AppError("Account cannot sign in", 401, "INVALID_CREDENTIALS")
  auditLogger.log({ actorId: user.id, action: "AUTH_LOGIN_SUCCESS", status: "SUCCESS", details: { method: "passkey" } })
  return issueAuthSessionForUser(user)
}

export async function listUserPasskeys(userId: string) {
  return repo.listPasskeys(userId)
}

export async function deleteUserPasskey(userId: string, passkeyId: string) {
  const result = await repo.deletePasskey(userId, passkeyId)
  if (!result.count) throw new AppError("Passkey not found", 404, "PASSKEY_NOT_FOUND")
  auditLogger.log({ actorId: userId, action: "AUTH_PASSKEY_DELETED", status: "SUCCESS" })
}
