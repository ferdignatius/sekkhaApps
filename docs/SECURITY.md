# Security Standards — Sekkha Apps

Dokumen ini merangkum kontrol keamanan yang diterapkan di `sekkha-api` dan `sekkha-frontend` berdasarkan OWASP.

## 1. Authentication & Session Lifecycle
- **Access Token**: JWT short-lived; dikirim lewat `Authorization: Bearer <token>`.
- **Refresh Token**: `HttpOnly` cookie (`sekkha_refresh_token`), `SameSite=Lax`, dengan rotation + reuse detection berbasis `familyId` di Redis (`auth:refresh:*`, `auth:user_refresh:${userId}`).
- **Cross-Tab Refresh**: Frontend menggunakan `coordinatedRefreshSession` (Web Locks API + `localStorage` lease fallback) agar tidak terjadi concurrent refresh storm.
- **Credential Revocation**: Perubahan/reset password langsung mencabut seluruh refresh token user dan menginvalidasi JWT lama via `passwordChangedAt`.
- **WebAuthn / Passkeys**: Menggunakan `@simplewebauthn/server` + challenge single-use di Redis (TTL 300s, `GETDEL`), `userVerification: "required"`, batas 10 passkey per akun, dan non-PII `userID`.

## 2. Data Protection & PII Encryption
- **Tier 2 PII Encryption**: `email`, `phone`, `classGrade`, dan `birthDate` dienkripsi at-rest dengan **AES-256-GCM** (`sekkha-api/src/lib/crypto.ts`). Ciphertext mentah tidak pernah dikembalikan ke client jika dekripsi gagal.
- **Blind Indexing**: Lookup kesetaraan (mis. `emailBindex`) menggunakan HMAC-SHA256 deterministik.
- **Password Hashing**: `bcryptjs` (dengan upgrade cost transparan saat login).

## 3. API & Transport Hardening
- **Validation**: Seluruh input divalidasi ketat dengan **Zod** di system boundary (`controllers.ts` / `validation.ts`).
- **Authorization**: `requireAuth` diikuti `requireRole(...)` di backend; UI frontend tidak pernah menjadi satu-satunya sumber otorisasi.
- **HTTP & Browser Headers**: `helmet` di `sekkha-api`; CSP, `permissions-policy`, dan `referrer` meta headers di `sekkha-frontend/src/routes/__root.tsx`.
- **CSRF & CORS**: `validateCookieCsrfMiddleware` (`X-Requested-With` / Origin check) pada `/api/auth/refresh` dan `/api/auth/logout`; CORS memakai explicit origin allowlist (`CORS_ORIGIN`).
- **Rate Limiting**: `express-rate-limit` (global, auth, refresh, OTP, school stats) dengan `TRUST_PROXY=2` untuk topologi Cloudflare → Nginx → container.
- **Audit Logging**: Event keamanan (login, logout, passkey, koreksi role, mutasi admin) dicatat lewat `auditLogger` dengan redaksi PII.
