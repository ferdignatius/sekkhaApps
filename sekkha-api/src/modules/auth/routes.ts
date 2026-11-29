import { Router } from "express"
import { requireAuth } from "../../middleware/auth"
import {
  handleRegisterRequest,
  handleRegisterVerifyOtp,
  handleResendOtp,
  handleRegister,
  handleLogin,
  handleVerify,
  handleForgotPassword,
  handleForgotPasswordRequest,
  handleForgotPasswordVerifyOtp,
  handleResetPassword,
  handleLogout,
  handleRefreshSession,
  handleListPasskeys,
  handlePasskeyRegistrationOptions,
  handlePasskeyRegistrationVerify,
  handlePasskeyLoginOptions,
  handlePasskeyLoginVerify,
  handleDeletePasskey,
} from "./controllers"

export const authRouter: Router = Router()

// OTP Registration Flow
authRouter.post("/register-request", handleRegisterRequest)
authRouter.post("/register-verify-otp", handleRegisterVerifyOtp)
authRouter.post("/resend-otp", handleResendOtp)

// 3-Step Forgot Password & Reset Flow
authRouter.post("/forgot-password/request", handleForgotPasswordRequest)
authRouter.post("/forgot-password/verify-otp", handleForgotPasswordVerifyOtp)
authRouter.post("/forgot-password/reset", handleResetPassword)

// Session & Auth endpoints
authRouter.post("/register", handleRegister)
authRouter.post("/login", handleLogin)
authRouter.post("/refresh", handleRefreshSession)
authRouter.post("/logout", handleLogout)
authRouter.post("/forgot-password", handleForgotPassword)
authRouter.get("/verify", handleVerify)


// Passkey credential management requires an authenticated member session.
authRouter.get("/passkey", requireAuth, handleListPasskeys)
authRouter.post("/passkey/register/options", requireAuth, handlePasskeyRegistrationOptions)
authRouter.post("/passkey/register/verify", requireAuth, handlePasskeyRegistrationVerify)
authRouter.delete("/passkey/:id", requireAuth, handleDeletePasskey)
authRouter.post("/passkey/login/options", handlePasskeyLoginOptions)
authRouter.post("/passkey/login/verify", handlePasskeyLoginVerify)
