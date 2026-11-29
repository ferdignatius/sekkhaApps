import type { ErrorRequestHandler } from "express"
import { ZodError } from "zod"
import crypto from "crypto"
import { AppError } from "../lib/AppError"

// F-20 Remediation: Strict environment check. Never leak raw database/internal error traces outside development
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const isDev = process.env.NODE_ENV === "development"
  const requestId = req.header("x-request-id") || crypto.randomUUID()
  const isAuth = /^\/api\/auth(?:\/|\?|$)/i.test(req.originalUrl ?? "")

  if (err instanceof ZodError) {
    const message = err.issues.map((i) => i.message).join(", ")
    res.status(400).json({
      status: "fail",
      code: 400,
      message: message || "Invalid request data",
      data: isAuth
        ? {
            error_code: "VALIDATION_ERROR",
            fields: Object.fromEntries(
              err.issues.filter((issue) => issue.path.length === 1)
                .map((issue) => [issue.path[0], issue.message])
            ),
          }
        : isDev ? { details: err.issues, requestId } : null,
    })
    return
  }

  const resolvedStatus =
    err instanceof AppError
      ? err.status
      : typeof err.status === "number"
        ? err.status
        : typeof err.statusCode === "number"
          ? err.statusCode
          : err.message === "Refresh token store unavailable"
            ? 503
            : 500
  console.error(JSON.stringify({ requestId, path: req.path, status: resolvedStatus, error: err.code || "INTERNAL_ERROR" }))

  const status = resolvedStatus
  // In staging/production, 500 errors always return safe generic error message
  const message = status < 500 || (isDev && !isAuth) ? (err.message ?? "Internal server error") : "Internal server error"
  const authCode = isAuth && err instanceof AppError && (status < 500 || err.code === "EMAIL_SEND_FAILED")
    ? err.code
    : null
  const retryAfter = isAuth && err instanceof AppError ? err.retryAfterSeconds : undefined
  if (retryAfter !== undefined) res.setHeader("Retry-After", String(retryAfter))

  res.status(status).json({
    status: "fail",
    code: status,
    message,
    data: authCode ? { error_code: authCode, ...(retryAfter === undefined ? {} : { retry_after_seconds: retryAfter }) }
      : isDev && status >= 500 ? { requestId } : null,
  })
}
