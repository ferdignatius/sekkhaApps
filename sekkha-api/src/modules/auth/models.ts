import type { RecoveryBinding } from "./internal/otpStore"
import { prisma } from "../../lib/prisma"
import { generateUniqueUserNumber } from "../../lib/userNumber"
import { encrypt, decrypt, generateBlindIndex } from "../../lib/crypto"
import { AppError } from "../../lib/AppError"

function safeDecrypt(val: string | null | undefined): string | null {
  if (!val) return null
  const decrypted = decrypt(val)
  if (!decrypted || /^[0-9a-fA-F]+:[0-9a-fA-F]+:[0-9a-fA-F]+$/.test(decrypted)) {
    return null
  }
  return decrypted
}

// ─── Models / Repository ─────────────────────────────────────────────────────
// Pure database operations — no business logic here.

export const authModels = {
  async findUserByEmail(email: string) {
    const clean = email.toLowerCase().trim()
    const bindex = generateBlindIndex(clean)
    if (!bindex) return null
    const user = await prisma.user.findFirst({
      where: {
        emailBindex: bindex,
        anonymizedAt: null,
      },
      include: { profile: true, stats: true },
    })
    if (!user) return null
    return {
      ...user,
      email: safeDecrypt(user.email),
      name: user.profile?.name ?? "",
    }
  },

  async findUserByUsername(username: string) {
    const user = await prisma.user.findFirst({
      where: {
        username: username.toLowerCase().trim(),
        anonymizedAt: null,
      },
      include: { profile: true, stats: true },
    })
    if (!user) return null
    return {
      ...user,
      email: safeDecrypt(user.email),
      name: user.profile?.name ?? "",
    }
  },

  async findUserByIdentifier(identifier: string) {
    const clean = identifier.trim().toLowerCase()
    if (!clean) return null
    const isNumericId = /^\d{8,12}$/.test(clean)
    const bindex = generateBlindIndex(clean)
    const user = await prisma.user.findFirst({
      where: {
        anonymizedAt: null,
        OR: [
          ...(isNumericId ? [{ userNumber: BigInt(clean) }] : []),
          ...(bindex ? [{ emailBindex: bindex, emailVerifiedAt: { not: null } }] : []),
          { username: clean },
        ],
      },
      include: { profile: { select: { name: true } }, stats: true },
    })
    if (!user) return null
    return {
      ...user,
      email: safeDecrypt(user.email),
      name: user.profile?.name ?? "",
    }
  },

  async findUserById(userId: string) {
    const user = await prisma.user.findFirst({
      where: {
        id: userId,
        anonymizedAt: null,
      },
      select: {
        id: true,
        userNumber: true,
        username: true,
        email: true,
        role: true,
        isClaimed: true,
        passwordChangedByUser: true,
        emailVerifiedAt: true,
        passwordChangedAt: true,
        onboardingCompleted: true,
        anonymizedAt: true,
        profile: {
          select: { name: true },
        },
      },
    })
    if (!user) return null
    return {
      id: user.id,
      userNumber: user.userNumber,
      username: user.username,
      email: safeDecrypt(user.email),
      name: user.profile?.name ?? "",
      role: user.role,
      isClaimed: user.isClaimed,
      passwordChangedByUser: user.passwordChangedByUser,
      emailVerifiedAt: user.emailVerifiedAt,
      passwordChangedAt: user.passwordChangedAt,
      onboardingCompleted: user.onboardingCompleted,
      anonymizedAt: user.anonymizedAt,
    }
  },

  async generateUniqueUsername(baseName: string): Promise<string> {
    const rawClean = baseName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 15)
    const clean =
      !rawClean || rawClean.length < 3 || /^\d+$/.test(rawClean)
        ? `member${rawClean}`.slice(0, 15)
        : rawClean

    const existingUsers = await prisma.user.findMany({
      where: {
        username: {
          startsWith: clean,
        },
      },
      select: { username: true },
    })

    if (existingUsers.length === 0) {
      return clean
    }

    const taken = new Set(existingUsers.map((u) => u.username?.toLowerCase()))
    if (!taken.has(clean)) {
      return clean
    }

    let counter = 1
    while (taken.has(`${clean}${counter}`)) {
      counter++
    }
    return `${clean}${counter}`
  },

  generateUserNumber(client?: any, date?: Date) {
    return generateUniqueUserNumber(client || prisma, date)
  },

  async createUser(data: {
    email: string
    name: string
    password?: string
    username?: string
  }) {
    let username = data.username || (await this.generateUniqueUsername(data.name))
    let attempts = 0
    const maxAttempts = 15
    while (attempts < maxAttempts) {
      attempts++
      const userNumber = await this.generateUserNumber(prisma)
      const cleanEmail = data.email ? data.email.toLowerCase().trim() : null
      const encryptedEmail = cleanEmail ? encrypt(cleanEmail) : null
      const emailBindex = cleanEmail ? generateBlindIndex(cleanEmail) : null

      try {
        const user = await prisma.user.create({
          data: {
            email: encryptedEmail,
            emailBindex,
            username,
            password: data.password,
            passwordChangedAt: new Date(),
            userNumber,
            isClaimed: true,
            claimedAt: new Date(),
            emailVerifiedAt: new Date(),
            onboardingCompleted: false,
            lastActiveAt: new Date(),
            profile: {
              create: {
                name: data.name,
              },
            },
            stats: {
              create: {
                points: 0,
              },
            },
          },
          include: {
            profile: true,
            stats: true,
          },
        })

        return {
          ...user,
          email: cleanEmail,
          name: user.profile?.name ?? data.name,
        }
      } catch (err: any) {
        const target = Array.isArray(err?.meta?.target)
          ? err.meta.target.join(",")
          : String(err?.meta?.target || "")
        if (err?.code === "P2002") {
          if (target.includes("email")) {
            throw new AppError("Email already registered", 409, "EMAIL_ALREADY_REGISTERED")
          }
          if (target.includes("username") && data.username) {
            throw new AppError("Username already taken", 409, "USERNAME_ALREADY_TAKEN")
          }
          if (
            (target.includes("user_number") ||
              target.includes("userNumber") ||
              (target.includes("username") && !data.username)) &&
            attempts < maxAttempts
          ) {
            if (!data.username && target.includes("username")) {
              const candidate = await this.generateUniqueUsername(data.name)
              username = candidate === username ? `${candidate}${attempts}` : candidate
            }
            await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 25) + 5))
            continue
          }
        }
        throw err
      }
    }

    throw new AppError(
      "Failed to create account due to registration concurrency, please try again.",
      409,
      "REGISTRATION_CONFLICT"
    )
  },

  async updateUserPassword(binding: RecoveryBinding, passwordHash: string) {
    return prisma.user.updateMany({
      where: {
        id: binding.userId,
        anonymizedAt: null,
        isClaimed: true,
        emailBindex: binding.emailBindex,
        emailVerifiedAt: new Date(binding.emailVerifiedAtMs),
        passwordChangedAt: binding.passwordVersion === null ? null : new Date(binding.passwordVersion),
      },
      data: {
        password: passwordHash,
        passwordChangedByUser: true,
        passwordChangedAt: new Date(Math.max(Date.now(), (binding.passwordVersion ?? 0) + 1)),
      },
    })
  },

  async getPasskeyUser(userId: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, anonymizedAt: null },
      select: { id: true, role: true, isClaimed: true, password: true, passwordChangedAt: true, onboardingCompleted: true, email: true, username: true, userNumber: true, profile: { select: { name: true } } },
    })
    if (!user) return null
    return { ...user, name: user.profile?.name ?? "", email: safeDecrypt(user.email) }
  },

  async listPasskeys(userId: string) {
    return prisma.passkeyCredential.findMany({
      where: { userId },
      select: { id: true, label: true, deviceType: true, backedUp: true, createdAt: true, lastUsedAt: true },
      orderBy: { createdAt: "desc" },
    })
  },

  async getPasskeyCredentials(userId: string) {
    return prisma.passkeyCredential.findMany({ where: { userId }, select: { credentialId: true, transports: true } })
  },

  async countPasskeys(userId: string) {
    return prisma.passkeyCredential.count({ where: { userId } })
  },

  async createPasskey(
    data: { userId: string; credentialId: string; publicKey: Uint8Array; counter: number; deviceType: string; backedUp: boolean; transports: string[]; label?: string },
    passwordVersion: number | null,
    limit: number,
  ) {
    return prisma.$transaction(async (tx) => {
      // Serialize enrollment with other enrollments and credential changes for this user.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${data.userId} FOR UPDATE`
      const user = await tx.user.findFirst({
        where: {
          id: data.userId,
          anonymizedAt: null,
          isClaimed: true,
          passwordChangedAt: passwordVersion === null ? null : new Date(passwordVersion),
        },
        select: { email: true, emailVerifiedAt: true },
      })
      if (!user) throw new AppError("Confirm your password again to add a passkey", 403, "PASSKEY_REAUTH_REQUIRED")
      if (await tx.passkeyCredential.count({ where: { userId: data.userId } }) >= limit) {
        throw new AppError("Maximum number of passkeys reached", 409, "PASSKEY_LIMIT_REACHED")
      }
      const saved = await tx.passkeyCredential.create({ data })
      return { saved, recipient: user.emailVerifiedAt ? safeDecrypt(user.email) : null }
    })
  },

  async findPasskeyByCredentialId(credentialId: string) {
    return prisma.passkeyCredential.findUnique({ where: { credentialId }, include: { user: true } })
  },

  async updatePasskeyUsage(id: string, counter: number) {
    return prisma.passkeyCredential.update({ where: { id }, data: { counter, lastUsedAt: new Date() } })
  },

  async deletePasskey(userId: string, id: string) {
    return prisma.passkeyCredential.deleteMany({ where: { id, userId } })
  },

  async touchLastActiveAt(userId: string, at: Date = new Date()) {
    return prisma.user.updateMany({
      where: { id: userId, anonymizedAt: null },
      data: { lastActiveAt: at },
    })
  },
}

// Named exports delegating dynamically to authModels
export const findUserByEmail = (...args: Parameters<typeof authModels.findUserByEmail>) => authModels.findUserByEmail(...args)
export const findUserByUsername = (...args: Parameters<typeof authModels.findUserByUsername>) => authModels.findUserByUsername(...args)
export const findUserByIdentifier = (...args: Parameters<typeof authModels.findUserByIdentifier>) => authModels.findUserByIdentifier(...args)
export const findUserById = (...args: Parameters<typeof authModels.findUserById>) => authModels.findUserById(...args)
export const generateUniqueUsername = (...args: Parameters<typeof authModels.generateUniqueUsername>) => authModels.generateUniqueUsername(...args)
export const createUser = (...args: Parameters<typeof authModels.createUser>) => authModels.createUser(...args)
export const updateUserPassword = (...args: Parameters<typeof authModels.updateUserPassword>) => authModels.updateUserPassword(...args)
export const touchLastActiveAt = (...args: Parameters<typeof authModels.touchLastActiveAt>) => authModels.touchLastActiveAt(...args)

export const getPasskeyUser = (...args: Parameters<typeof authModels.getPasskeyUser>) => authModels.getPasskeyUser(...args)
export const listPasskeys = (...args: Parameters<typeof authModels.listPasskeys>) => authModels.listPasskeys(...args)
export const getPasskeyCredentials = (...args: Parameters<typeof authModels.getPasskeyCredentials>) => authModels.getPasskeyCredentials(...args)
export const countPasskeys = (...args: Parameters<typeof authModels.countPasskeys>) => authModels.countPasskeys(...args)
export const createPasskey = (...args: Parameters<typeof authModels.createPasskey>) => authModels.createPasskey(...args)
export const findPasskeyByCredentialId = (...args: Parameters<typeof authModels.findPasskeyByCredentialId>) => authModels.findPasskeyByCredentialId(...args)
export const updatePasskeyUsage = (...args: Parameters<typeof authModels.updatePasskeyUsage>) => authModels.updatePasskeyUsage(...args)
export const deletePasskey = (...args: Parameters<typeof authModels.deletePasskey>) => authModels.deletePasskey(...args)
