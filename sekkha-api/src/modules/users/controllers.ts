import type { Request, Response, NextFunction } from "express"
import { z } from "zod"
import { gmailEmailSchema } from "../../lib/emailValidation"
import { userServices } from "./services"

export const UpdateProfileSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Username must be at least 3 characters")
    .max(30, "Username maximum 30 characters")
    .regex(/^[a-zA-Z0-9_.]+$/, "Username may only contain letters, numbers, dots, or underscores")
    .optional(),
  name: z.string().trim().min(1, "Name must be at least 1 character").max(100).optional(),
  school: z.string().trim().max(100).optional().nullable(),
  school_id: z.string().optional().nullable(),
})

export const RequestEmailVerificationSchema = z.object({
  email: gmailEmailSchema,
})

export const ConfirmEmailVerificationSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "Verification code must be 6 digits"),
  current_password: z.string().min(1, "Current password is required").max(128),
})

export const RequestChangePasswordOtpSchema = z.object({
  current_password: z.string().max(128, "Password maximum 128 characters").optional(),
})

export const ChangePasswordSchema = z.object({
  current_password: z.string().min(1, "Current password is required").max(128, "Password maximum 128 characters"),
  new_password: z.string().min(8, "New password must be at least 8 characters").max(128, "Password maximum 128 characters"),
  otp: z.string().trim().length(6, "Verification code must be 6 digits").optional(),
})

export const DeleteAccountSchema = z.object({
  password: z
    .string()
    .min(1, "Password confirmation is required")
    .max(128, "Password must be at most 128 characters"),
  confirmation: z.string().optional(),
})

function successEnvelope(
  res: Response,
  code: number = 200,
  message: string = "Request completed successfully",
  data: any = null
) {
  res.status(code).json({
    status: "success",
    code,
    message,
    data,
  })
}

export const userControllers = {
  async completeOnboarding(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const completed = z.object({ onboarding_completed: z.literal(true), skipped: z.boolean().optional() }).parse(req.body)
      const result = await userServices.completeOnboarding(req.user!.userId, completed.skipped === true)
      successEnvelope(res, 200, "Onboarding completed", result)
    } catch (err) {
      next(err)
    }
  },

  async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId
      const profile = await userServices.getProfile(userId)
      if (!profile) {
        res.status(404).json({
          status: "fail",
          code: 404,
          message: "User not found",
          data: null,
        })
        return
      }
      successEnvelope(res, 200, "Request completed successfully", profile)
    } catch (err) {
      next(err)
    }
  },

  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawBody = req.body || {}
      // AC-USR-05: Forbidden fields check
      const forbiddenKeys = ["email", "user_number", "userNumber", "role", "points"]
      const matchedForbidden = forbiddenKeys.filter((k) => k in rawBody)
      if (matchedForbidden.length > 0) {
        res.status(400).json({
          status: "fail",
          code: 400,
          message: `Field [${matchedForbidden.join(", ")}] cannot be updated via PATCH /api/users/me. Use the dedicated email verification or change-password endpoints.`,
          data: null,
        })
        return
      }

      const body = UpdateProfileSchema.parse(rawBody)
      const userId = req.user!.userId
      const authHeader = req.headers.authorization
      const updated = await userServices.updateProfile(userId, body, authHeader)
      successEnvelope(res, 200, "Profile updated successfully", updated)
    } catch (err: any) {
      if (err.statusCode) {
        res.status(err.statusCode).json({
          status: "fail",
          code: err.statusCode,
          message: err.message,
          data: null,
        })
        return
      }
      next(err)
    }
  },

  async requestEmailVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = RequestEmailVerificationSchema.parse(req.body)
      const userId = req.user!.userId
      const result = await userServices.requestEmailVerification(userId, email)
      successEnvelope(res, 200, "Verification code sent if the email is available", result)
    } catch (err: any) {
      if (err.statusCode) {
        res.status(err.statusCode).json({
          status: "fail",
          code: err.statusCode,
          message: err.message,
          data: null,
        })
        return
      }
      next(err)
    }
  },

  async confirmEmailVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { code, current_password } = ConfirmEmailVerificationSchema.parse(req.body)
      const userId = req.user!.userId
      const result = await userServices.confirmEmailVerification(userId, code, current_password)
      successEnvelope(res, 200, "Email verified successfully", result)
    } catch (err: any) {
      if (err.statusCode) {
        res.status(err.statusCode).json({
          status: "fail",
          code: err.statusCode,
          message: err.message,
          data: null,
        })
        return
      }
      next(err)
    }
  },

  async requestChangePasswordOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = RequestChangePasswordOtpSchema.parse(req.body)
      const userId = req.user!.userId
      const result = await userServices.requestChangePasswordOtp(userId, body.current_password)
      successEnvelope(res, 200, "Verification code sent to your registered email", result)
    } catch (err: any) {
      if (err.statusCode) {
        res.status(err.statusCode).json({
          status: "fail",
          code: err.statusCode,
          message: err.message,
          data: null,
        })
        return
      }
      next(err)
    }
  },

  async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = ChangePasswordSchema.parse(req.body)
      const userId = req.user!.userId
      const result = await userServices.changePassword(
        userId,
        body.current_password,
        body.new_password,
        body.otp
      )
      successEnvelope(res, 200, "Password updated successfully. All other sessions have been signed out.", result)
    } catch (err: any) {
      if (err.statusCode) {
        res.status(err.statusCode).json({
          status: "fail",
          code: err.statusCode,
          message: err.message,
          data: null,
        })
        return
      }
      next(err)
    }
  },

  async getAttendances(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId
      const limit = parseInt(req.query.limit as string, 10) || 10
      const cursor = req.query.cursor ? String(req.query.cursor) : undefined
      const result = await userServices.getAttendances(userId, limit, cursor)
      successEnvelope(res, 200, "Request completed successfully", result)
    } catch (err) {
      next(err)
    }
  },

  async getStreak(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId
      const streak = await userServices.getStreak(userId)
      successEnvelope(res, 200, "Request completed successfully", streak)
    } catch (err) {
      next(err)
    }
  },

  async getActivityHeatmap(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId
      const rawYear = req.query.year ? parseInt(String(req.query.year), 10) : undefined
      const heatmap = await userServices.getWeeklyActivityHeatmap(
        userId,
        rawYear && !Number.isNaN(rawYear) ? rawYear : undefined
      )
      successEnvelope(res, 200, "Request completed successfully", heatmap)
    } catch (err) {
      next(err)
    }
  },

  async getServiceRoles(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await userServices.getServiceRoles(req.user!.userId)
      res.json({ status: "success", code: 200, data })
    } catch (error) {
      next(error)
    }
  },

  async getPointTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId
      const limit = Math.min(Math.max(parseInt(req.query.limit as string, 10) || 15, 1), 50)
      const cursor =
        typeof req.query.cursor === "string" && req.query.cursor.trim()
          ? req.query.cursor.trim()
          : undefined
      const paginated = req.query.paginated === "true"
      const transactions = await userServices.getPointTransactions(userId, limit, cursor)
      res.json({
        status: "success",
        code: 200,
        message: "Points history retrieved successfully",
        data:
          paginated || cursor
            ? {
                items: transactions.items,
                has_more: transactions.has_more,
                next_cursor: transactions.next_cursor,
              }
            : transactions.items,
        items: transactions.items,
        has_more: transactions.has_more,
        next_cursor: transactions.next_cursor,
      })
    } catch (err) {
      next(err)
    }
  },

  async exportData(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.userId
      const data = await userServices.exportUserData(userId)
      if (!data) {
        res.status(404).json({
          status: "fail",
          code: 404,
          message: "User not found",
          data: null,
        })
        return
      }
      res.setHeader("Content-Type", "application/json")
      res.setHeader("Content-Disposition", `attachment; filename="sekkha-data-${data.account.user_number || userId}.json"`)
      res.json(data)
    } catch (err) {
      next(err)
    }
  },

  async deleteAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { password } = DeleteAccountSchema.parse(req.body)
      const userId = req.user!.userId
      const authHeader = req.headers.authorization
      const result = await userServices.deleteAccount(userId, password, authHeader)
      successEnvelope(res, 200, result.message, null)
    } catch (err: any) {
      if (err.statusCode) {
        res.status(err.statusCode).json({
          status: "fail",
          code: err.statusCode,
          message: err.message,
          data: null,
        })
        return
      }
      next(err)
    }
  },

  getBadgesDisabled(req: Request, res: Response): void {
    res.status(404).json({
      status: "fail",
      code: 404,
      message: "Endpoint not found. The badge and level systems have been deprecated.",
      data: null,
    })
  },

  getLevelDisabled(req: Request, res: Response): void {
    res.status(404).json({
      status: "fail",
      code: 404,
      message: "Endpoint not found. The badge and level systems have been deprecated.",
      data: null,
    })
  },
}
