# PRD: WebAuthn / Passkey Biometric Authentication - Sekkha Apps

| Metadata | Detail |
| --- | --- |
| **Document** | Product Requirement Document (PRD) |
| **Feature** | Biometric Sign-In (WebAuthn / Passkeys) |
| **Application** | Sekkha Apps |
| **Version** | 1.0.0 |
| **Status** | Draft / Ready for Implementation |
| **Related Docs** | [auth.md](./auth.md), [profile-and-settings.md](../users/profile-and-settings.md) |

---

## 1. Latar Belakang & Tujuan

Saat ini autentikasi Sekkha menggunakan email/username + password. Di perangkat mobile (terutama iOS), PWA yang terpasang di Home Screen memiliki storage/cookie yang terisolasi dari browser Safari maupun in-app browser (WhatsApp/Instagram/Telegram). Akibatnya, user yang sudah login di PWA tetap diminta login ulang ketika membuka deep link event dari luar PWA.

Fitur **WebAuthn / Passkeys** memungkinkan user masuk menggunakan biometrik bawaan perangkat (**Face ID / Touch ID** di iOS & macOS, **Fingerprint / Face Unlock** di Android, **Windows Hello** di Windows). Karena Passkey tersimpan di **iCloud Keychain** atau **Google Password Manager** dan terikat ke domain (`sekkha-puggala.vercel.app`), kredensial tetap dapat digunakan lintas PWA dan browser dengan 1 kali tap.

### Goals
1. Menyediakan login biometrik 1-tap (*passwordless discoverable*) dan *conditional autofill* di halaman `/login`.
2. Menyediakan alur pendaftaran Passkey yang tidak memaksa (melalui **Profile Settings** dan prompt ringan 1x setelah login password).
3. Memastikan **zero breaking change** terhadap data user eksisting (email terenkripsi, `passwordHash`, `user_number`, `passwordChangedAt`, dan alur login password tetap menjadi fallback utama).
4. Memastikan keamanan setara atau lebih baik dari login password (challenge single-use di Redis, validasi `rpID` & `origin`, anti-replay, dan rate limiting).

### Non-Goals
- Tidak menghapus atau menggantikan login email/username + password.
- Tidak mengubah skema atau isi tabel `users` yang sudah ada.
- Tidak mendukung OAuth / social login pihak ketiga.

---

## 2. Arsitektur Data & Invariant Keamanan

### 2.1 Skema Database (`sekkha-api/prisma/schema.prisma`)
Menambah model anak `PasskeyCredential` (`passkey_credentials`) yang bersifat *additive-only* dengan `onDelete: Cascade` ke `User`:

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `id` | `String @id @default(cuid())` | Primary key internal |
| `userId` | `String` (`@@index`) | Foreign key ke `users.id` (`onDelete: Cascade`) |
| `credentialId` | `String @unique` | Base64URL credential ID dari authenticator ($O(1)$ lookup) |
| `publicKey` | `Bytes` | Kunci publik COSE (bukan PII / rahasia) |
| `counter` | `Int @default(0)` | Signature counter untuk deteksi cloning |
| `deviceType` | `String` | `"singleDevice"` \| `"multiDevice"` |
| `backedUp` | `Boolean @default(false)` | Status sinkronisasi cloud keychain |
| `transports` | `String[] @default([])` | Transport hints (`"internal"`, `"hybrid"`, dll.) |
| `label` | `String?` | Nama perangkat yang mudah dibaca user (mis. `"iPhone Face ID"`) |
| `lastUsedAt` | `DateTime?` | Waktu terakhir dipakai login |
| `createdAt` | `DateTime @default(now())` | Waktu pendaftaran |

### 2.2 Aturan & Guardrail Data
1. **Challenge Single-Use di Redis**: Challenge pendaftaran & login disimpan di Redis dengan TTL **5 menit** (`300 detik`) dan dikonsumsi secara atomik (`GETDEL` / baca-lalu-hapus) agar tidak dapat di-replay.
2. **Non-PII WebAuthn `userID`**: Field `user.id` pada WebAuthn creation options wajib memakai UTF-8 bytes dari `users.id` (bukan email atau data pribadi terenkripsi).
3. **Batas Perangkat**: Maksimal **10 Passkey** per akun (`MAX_PASSKEYS_PER_USER = 10`).
4. **Prevent Duplicate Registration**: `register/options` wajib mengisi `excludeCredentials` dengan seluruh `credentialId` yang sudah dimiliki user.
5. **User Verification Required**: `userVerification: "required"` pada pendaftaran dan autentikasi agar biometrik/PIN perangkat wajib diverifikasi.
6. **Status Akun Konsisten**: Login Passkey wajib memvalidasi `anonymizedAt === null` dan `isClaimed === true`, serta menerbitkan JWT + `sekkha_refresh_token` HttpOnly cookie melalui helper sesi yang sama dengan login password (sehingga mekanisme `passwordChangedAt`, `auth:user_refresh:${userId}`, dan revocation tetap berlaku penuh).
7. **Ownership Check**: User hanya dapat melihat dan menghapus Passkey miliknya sendiri (`where: { id, userId }`).
8. **Rate Limiting**: Endpoint `/api/auth/passkey/login/*` menggunakan `authIpLimiter` + `authLimiter` yang sama dengan `/api/auth/login`.
9. **Konfirmasi Pendaftaran**: Settings meminta password saat ini. Prompt setelah login password memakai izin server sekali pakai yang berlaku dua menit dan terikat pada access token, refresh cookie, dan versi password sesi tersebut. Server mengirim notifikasi ke email terverifikasi setelah passkey tersimpan. Reset password mencabut sesi lama dan mempertahankan passkey yang sudah terdaftar.

---

## 3. Kontrak API (`sekkha-api`)

Semua endpoint menggunakan response envelope standar Sekkha.

| Method & Path | Auth | Deskripsi |
| --- | --- | --- |
| `GET /api/auth/passkey` | `requireAuth` | Mengambil daftar Passkey milik user (`id`, `label`, `deviceType`, `backedUp`, `lastUsedAt`, `createdAt`). |
| `POST /api/auth/passkey/register/options` | `requireAuth` | Menerima `currentPassword` dari Settings, atau izin sekali pakai dari sesi login password. Menyimpan challenge di Redis. |
| `POST /api/auth/passkey/register/verify` | `requireAuth` | Memverifikasi attestation dari browser, menyimpan `PasskeyCredential` (max 10; `409` jika duplikat). |
| `DELETE /api/auth/passkey/:id` | `requireAuth` | Menghapus Passkey milik user (`where: { id, userId }`). |
| `POST /api/auth/passkey/login/options` | Public (rate-limited) | Menghasilkan discoverable WebAuthn authentication options + `challengeId` (challenge disimpan di Redis). |
| `POST /api/auth/passkey/login/verify` | Public (rate-limited) | Memverifikasi assertion, memperbarui `counter` & `lastUsedAt`, menerbitkan JWT + `sekkha_refresh_token` cookie. |

---

## 4. Alur UI/UX (`sekkha-frontend`, UI Wajib Bahasa Inggris)

### 4.1 Halaman Login (`/login`)
- **Tombol `"Sign in with Passkey"`** (dengan icon sidik jari/Face ID) ditampilkan di bawah tombol Sign In utama apabila `browserSupportsWebAuthn()` bernilai `true`.
- **Passkey Autofill (Conditional UI)**: Input identifier pada `AuthForm` menggunakan `autoComplete="username webauthn"` dan memanggil `startAuthentication({ optionsJSON, useBrowserAutofill: true })` secara pasif saat `browserSupportsWebAuthnAutofill()` bernilai `true` (dengan `AbortController` bersih saat unmount atau manual submit).
- Setelah verifikasi sukses, `AuthContext` diperbarui dan user diarahkan sesuai `?redirectTo=` (atau `/onboarding` / `/home`), identik dengan login password.

### 4.2 Prompt Ringan Setelah Daftar atau Login Password
- Setelah user menyelesaikan pendaftaran lewat OTP atau berhasil login dengan password, server dapat menawarkan pendaftaran passkey lewat `data.passkey_enrollment_available`. Tampilkan dialog ringan jika izin tersedia, perangkat mendukung WebAuthn, akun belum memiliki passkey, dan user belum pernah menutup prompt di browser tersebut:
  - Judul: `"Enable Face ID / Fingerprint?"`
  - Deskripsi: `"Sign in faster next time using your device biometrics without typing your password."`
  - Tombol: `"Enable Now"` (langsung memicu registrasi Passkey) dan `"Maybe Later"`.

### 4.3 Manajemen Passkey di Profile Settings
- Tambahkan baris baru **"Biometric Sign-In (Passkeys)"** di `ProfileSettingsView` yang membuka `PasskeyManagementDialog`:
  - Menampilkan daftar perangkat terdaftar (`label`, tanggal dibuat, terakhir dipakai).
  - Tombol **"Add This Device"** untuk mendaftarkan perangkat saat ini (dengan label opsional yang default-nya terisi nama OS/browser).
  - Tombol hapus per perangkat dengan konfirmasi.

---

## 5. Konfigurasi Environment (`sekkha-api/.env`)

| Variable | Default (Dev) | Production (`sekkha-puggala.vercel.app`) |
| --- | --- | --- |
| `WEBAUTHN_RP_ID` | `localhost` | `sekkha-puggala.vercel.app` |
| `WEBAUTHN_RP_NAME` | `Sekkha Apps` | `Sekkha Apps` |
| `WEBAUTHN_ORIGIN` | `http://localhost:3000` | `https://sekkha-puggala.vercel.app` |

---

## 6. Kriteria Penerimaan (Acceptance Criteria)

1. User dapat mendaftarkan Passkey dari `Profile > Settings > Biometric Sign-In (Passkeys)` maupun dari prompt pasca-login password, lalu melihatnya di daftar perangkat.
2. User tidak dapat mendaftarkan Passkey yang sama dua kali (`excludeCredentials` + `409 Conflict`) maupun melebihi 10 Passkey per akun.
3. User dapat login 1-tap melalui tombol `"Sign in with Passkey"` maupun melalui keyboard autofill (`webauthn`) dan tetap mempertahankan deep-link `?redirectTo=`.
4. User yang belum pernah mendaftar Passkey atau berada di browser tanpa dukungan WebAuthn tetap dapat login normal dengan email/username + password tanpa gangguan UI.
5. Challenge Redis hanya dapat dipakai sekali; replay request ke `/verify` ditolak (`400`/`401`).
6. User yang akunnya dihapus atau di-anonymize otomatis kehilangan kredensial Passkey dan tidak dapat login via Passkey.
