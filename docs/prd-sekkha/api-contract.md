# Master API Contract: Sekkha Apps

> Kontrak terstruktur tersedia di [openapi.yaml](openapi.yaml). Halaman ini menyimpan konvensi dan rincian historis dari dokumen sumber, termasuk contoh yang awalnya ditulis sebagai pseudocode. Nilai konfigurasi runtime dapat berubah. Lihat `sekkha-api/src/app.ts` untuk batas frekuensi saat ini.

---

## 1. Konvensi & Standar Global

### 1.1. Base URL & Versioning
- **Base URL**: `http://localhost:4000/api` (Development) / `/api` (Production melalui reverse proxy).
- **Protokol**: JSON over HTTP/HTTPS, dan Server-Sent Events (SSE) untuk real-time stream.
- **Tanpa URL Prefix `/v1`**: Rute langsung dipasang di bawah domain fungsional `/api/<modul>`.

### 1.2. Format Respons Standar (*Standard Envelope*)
Setiap endpoint API mengembalikan format JSON standar:

```json
{
  "status": "success",
  "code": 200,
  "message": "Request completed successfully",
  "data": {}
}
```

- `status`: `"success"` atau `"fail"`.
- `code`: Nilai integer kode status HTTP (misal: 200, 201, 400, 401, 403, 404, 409, 429, 500).
- `message`: Kalimat deskriptif dalam Bahasa Indonesia atau Inggris.
- `data`: Objek payload hasil query/mutasi saat sukses, atau `null` saat terjadi kegagalan. Untuk endpoint paginasi, metadata diletakkan di `data.pagination` atau bersama payload array.

### 1.3. Matriks Peran Pengguna (*Role Matrix*)
Sistem menggunakan 4 tingkatan peran (*role*) resmi:
| Role (Kode) | Label | Hak Akses Utama |
|---|---|---|
| `member` | Member | Akses profil pribadi, melihat jadwal acara publik, kartu QR anggota permanen, papan peringkat. |
| `activist` | Activist | Seluruh hak `member` + melihat jadwal acara khusus aktivis (`visibility: activist`). *Catatan: Aktivis tidak memiliki hak take absensi jemaat.* |
| `organizer` | Organizer | Seluruh hak `activist` + manajemen event, scanner presensi jemaat (`POST /events/:id/attendances`), rekap presensi, direktori jemaat, pembuatan People manual, recency alert, analitik insight vihara, dan konfigurasi master data (read-only). |
| `admin` | Super Administrator | Akses penuh (*bypass* semua role guard), manajemen akun, reset password, CRUD konfigurasi master data, season activation, audit log. |

### 1.4. Keamanan & Proteksi Rate Limiting
1. **Autentikasi**:
   - **Access Token**: JWT berdurasi 15 menit dikirim via header `Authorization: Bearer <accessToken>`.
   - **Refresh Token**: Disimpan dalam `HttpOnly`, `SameSite=Lax`, `Secure` cookie bernama `sekkha_refresh_token` dengan rotasi token saat `/api/auth/refresh`.
2. **Perlindungan Data Pribadi (UU PDP / GDPR)**:
   - Field PII (Nomor Telepon dan Tanggal Lahir) dienkripsi di level database (*at-rest*) dengan algoritma **AES-256-GCM**.
   - Pencarian email menggunakan **HMAC-SHA256 Blind Index** (`emailBindex`) sehingga pencarian $O(1)$ tetap aman tanpa mengekspos data mentah.
3. **Batas Frekuensi Permintaan (*Rate Limiting*)**:
   - **Global**: 300 req/menit per IP.
   - **Autentikasi (`/login`, `/register`, `/refresh`)**: 30 req/15 menit per IP.
   - **OTP (`/register-request`, `/forgot-password/request`)**: 5 req/15 menit per IP.
   - **Verifikasi Email (`/users/email-verification/*`)**: 5 req/15 menit per user dan per IP.
   - **Statistik Sekolah (`/schools/stats`)**: 30 req/menit per IP.

---

## 2. Daftar Isi Modul
1. [Modul 1: Autentikasi (`/api/auth`)](#modul-1-autentikasi-apiauth)
2. [Modul 2: Pengguna & Profil Pribadi (`/api/users`)](#modul-2-pengguna--profil-pribadi-apiusers)
3. [Modul 3: Beranda / Dashboard (`/api/home`)](#modul-3-beranda--dashboard-apihome)
4. [Modul 4: Acara & Presensi (`/api/events`)](#modul-4-acara--presensi-apievents)
5. [Modul 5: Papan Peringkat / Leaderboard (`/api/leaderboard`)](#modul-5-papan-peringkat--leaderboard-apileaderboard)
6. [Modul 6: Manajemen Umat & Tim (`/api/people`)](#modul-6-manajemen-umat--tim-apipeople)
7. [Modul 7: Analitik Pengurus & Early Warning Alerts (`/api/pengurus`)](#modul-7-analitik-pengurus--early-warning-alerts-apipengurus)
8. [Modul 8: Master Data Sekolah (`/api/schools`)](#modul-8-master-data-sekolah-apischools)
9. [Modul 9: Konfigurasi & Master Data (`/api/configure`)](#modul-9-konfigurasi--master-data-apiconfigure)

---

## Modul 1: Autentikasi (`/api/auth`)

Mengelola registrasi akun berbasis OTP, login password, refresh sesi, dan alur lupa password 3-tahap.

### 1. `POST /api/auth/register-request`
Mengirimkan 6 digit kode OTP registrasi ke email calon pengguna.
- **Akses**: Publik
- **Request Body**:
  ```json
  {
    "email": "budi@example.com",
    "password": "Password123!",
    "name": "Budi Santoso"
  }
  ```
  *(Catatan: `username` dan `user_number` tidak dikirim client. Keduanya di-generate sistem setelah OTP terverifikasi.)*
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Kode OTP registrasi telah dikirim ke email Anda",
    "data": { "expires_in_seconds": 600 }
  }
  ```

### 2. `POST /api/auth/register-verify-otp`
Memverifikasi kode OTP registrasi, membuat akun pengguna baru di database dengan role default `member`, dan langsung menerbitkan sesi aktif.
- **Akses**: Publik
- **Request Body**:
  ```json
  {
    "email": "budi@example.com",
    "otp": "123456"
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "status": "success",
    "code": 201,
    "message": "Registrasi akun berhasil",
    "data": {
      "accessToken": "eyJhbGciOiJIUzI1NiIsIn...",
      "expiresInSeconds": 900,
      "onboarding_completed": false,
      "user": {
        "id": "usr_abc123",
        "user_number": 2026102301,
        "email": "budi@example.com",
        "username": "budi48291",
        "name": "Budi Santoso",
        "role": "member"
      }
    }
  }
  ```

### 3. `POST /api/auth/resend-otp`
Mengirim ulang OTP registrasi jika kode kedaluwarsa atau belum diterima.
- **Akses**: Publik
- **Request Body**:
  ```json
  { "email": "budi@example.com" }
  ```
- **Aturan**: Wajib menunggu cooldown 60 detik antar permintaan resend (`429 OTP_RESEND_COOLDOWN`) dan memiliki sesi OTP registrasi yang aktif (jika sudah terdaftar atau tidak ada sesi aktif, mengembalikan `400 REGISTRATION_SESSION_EXPIRED`).
- **Response (200 OK)**: Sama seperti `POST /register-request`.

### 4. `POST /api/auth/login`
Masuk dengan kredensial password.
- **Akses**: Publik
- **Request Body**:
  ```json
  {
    "identifier": "budi@example.com",
    "password": "Password123!"
  }
  ```
  *(Catatan: `identifier` menerima `username`, `userNumber` 10-digit, atau `email` yang sudah terverifikasi).*
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Login berhasil",
    "data": {
      "accessToken": "eyJhbGciOiJIUzI1NiIsIn...",
      "expiresInSeconds": 900,
      "onboarding_completed": true,
      "requires_password_change": false,
      "user": {
        "id": "usr_abc123",
        "user_number": 2026102301,
        "email": "budi@example.com",
        "username": "budi48291",
        "name": "Budi Santoso",
        "role": "member"
      }
    }
  }
  ```
  *(Header set-cookie: `sekkha_refresh_token=...; HttpOnly; SameSite=Lax`)*

  Untuk akun pre-provisioning yang belum claim (`is_claimed: false`) dan masih memakai password dummy, response berisi `requires_password_change: true` dan token onboarding terbatas yang hanya boleh mengakses `POST /api/users/change-password`, `POST /api/users/email-verification/*`, dan `PATCH /api/users/me/onboarding`.

### 5. `POST /api/auth/refresh`
Memperbarui Access Token menggunakan token dari HttpOnly cookie.
- **Akses**: Publik (memerlukan cookie `sekkha_refresh_token`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Sesi token berhasil diperbarui",
    "data": {
      "accessToken": "eyJhbGciOiJIUzI1NiIsIn...",
      "expiresInSeconds": 900,
      "user": {
        "id": "usr_abc123",
        "user_number": 2026102301,
        "email": "budi@example.com",
        "username": "budi48291",
        "name": "Budi Santoso",
        "role": "member",
        "onboarding_completed": true
      }
    }
  }
  ```

### 6. `POST /api/auth/logout`
Mencabut sesi saat ini dan menghapus cookie refresh token.
- **Akses**: Terautentikasi (`requireAuth`)
- **Headers**: `Authorization: Bearer <accessToken>`
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Logout berhasil",
    "data": null
  }
  ```

### 7. `GET /api/auth/verify`
Memverifikasi keabsahan JWT saat booting aplikasi web.
- **Akses**: Terautentikasi (`requireAuth`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Sesi valid",
    "data": {
      "user": {
        "id": "usr_abc123",
        "user_number": 2026102301,
        "email": "budi@example.com",
        "username": "budi48291",
        "name": "Budi Santoso",
        "role": "member"
      },
      "onboarding_completed": true
    }
  }
  ```

### 8. `POST /api/auth/forgot-password/request`
Meminta pengiriman OTP reset kata sandi (Anti Email-Enumeration: selalu mengembalikan respons sukses meskipun email belum terdaftar).
- **Akses**: Publik
- **Request Body**:
  ```json
  { "email": "budi@example.com" }
  ```
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Jika email terdaftar, instruksi dan kode OTP reset password telah dikirim",
    "data": null
  }
  ```

### 9. `POST /api/auth/forgot-password/verify-otp`
Memvalidasi OTP reset password dan mendapatkan `reset_token`.
- **Akses**: Publik
- **Request Body**:
  ```json
  {
    "email": "budi@example.com",
    "otp": "654321"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "OTP valid",
    "data": {
      "reset_token": "rst_token_string_here",
      "expires_in_seconds": 600
    }
  }
  ```

### 10. `POST /api/auth/forgot-password/reset`
Menetapkan password baru menggunakan `reset_token`. Seluruh sesi login lama otomatis dibatalkan.
- **Akses**: Publik
- **Request Body**:
  ```json
  {
    "email": "budi@example.com",
    "reset_token": "rst_token_string_here",
    "newPassword": "NewStrongPassword123!"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Password berhasil diperbarui. Silakan login kembali.",
    "data": null
  }
  ```

---

## Modul 2: Pengguna & Profil Pribadi (`/api/users`)

Mengelola profil mandiri, account claim, perubahan email, riwayat presensi, mutasi poin, streak, dan hak kepatuhan privasi data pribadi (UU PDP). Badge dan level tidak ada pada produk ini.

### 1. `GET /api/users/me`
Mengambil detail profil akun yang sedang login.
- **Akses**: Terautentikasi (`requireAuth`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Request completed successfully",
    "data": {
      "id": "usr_abc123",
      "user_number": 2026102301,
      "username": "budi48291",
      "name": "Budi Santoso",
      "email": "budi@example.com",
      "email_verified": true,
      "pending_email": null,
      "role": "member",
      "is_claimed": true,
      "onboarding_completed": true,
      "school_id": "sch_12345",
      "school": "SMA Negeri 1 Jakarta",
      "class_grade": "11",
      "points": 350,
      "joined_at": "2026-10-23T00:00:00.000Z"
    }
  }
  ```

### 2. `PATCH /api/users/me`
Memperbarui profil mandiri pengguna.
- **Akses**: Terautentikasi (`requireAuth`)
- **Request Body** *(semua opsional)*:
  ```json
  {
    "name": "Budi Santoso",
    "username": "budi.santoso",
    "school_id": "sch_12345",
    "class_grade": "11"
  }
  ```
  *(Catatan: `email`, `user_number`, dan `role` tidak dapat diubah lewat endpoint ini. Email diubah lewat `POST /api/users/email-verification/request`.)*
- **Response (200 OK)**: Envelope standar dengan `data` berbentuk sama seperti `GET /api/users/me`.

### 3. `PATCH /api/users/me/onboarding`
Menyelesaikan tahap awal perkenalan/onboarding profil pengguna.
- **Akses**: Terautentikasi (`requireAuth`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Onboarding completed",
    "data": { "onboarding_completed": true }
  }
  ```

### 4. `GET /api/users/me/streak`
Mengambil status keaktifan beruntun mingguan (*weekly attendance streak*).
- **Akses**: Terautentikasi (`requireAuth`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Request completed successfully",
    "data": {
      "current_streak": 4,
      "longest_streak": 12,
      "last_attended": "2026-09-13T09:30:00.000Z"
    }
  }
  ```

### 5. `GET /api/users/me/attendances`
Mengambil riwayat absensi acara yang pernah dihadiri.
- **Akses**: Terautentikasi (`requireAuth`)
- **Query Parameters**: `limit` (default: 10, max: 50), `cursor` (opsional)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Request completed successfully",
    "data": {
      "items": [
        {
          "id": "att_123",
          "event_id": "evt_456",
          "event_title": "Kebaktian Remaja",
          "event_date": "2026-09-13T09:00:00.000Z",
          "method": "qr",
          "points_earned": 25,
          "scanned_at": "2026-09-13T09:15:22.000Z"
        }
      ],
      "pagination": { "next_cursor": null, "total": 42 }
    }
  }
  ```

### 6. `GET /api/users/me/point-transactions`
Mengambil riwayat mutasi penambahan/pengurangan poin.
- **Akses**: Terautentikasi (`requireAuth`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Request completed successfully",
    "data": {
      "items": [
        {
          "id": "tx_789",
          "points": 50,
          "type": "event_attendance",
          "description": "Presensi Acara: Kebaktian Remaja",
          "created_at": "2026-09-13T09:15:22.000Z"
        }
      ]
    }
  }
  ```

### 7. `POST /api/users/change-password`
Mengubah kata sandi akun secara mandiri. Untuk akun pre-provisioning yang belum claim, `currentPassword` adalah password dummy dan endpoint ini menjadi langkah wajib claim account.
- **Akses**: Terautentikasi (`requireAuth`)
- **Request Body**:
  ```json
  {
    "currentPassword": "OldPassword123!",
    "newPassword": "NewStrongPassword456!"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Password berhasil diubah. Seluruh sesi lain telah dikeluarkan.",
    "data": { "password_changed_by_user": true, "is_claimed": false }
  }
  ```
  *(Catatan: `is_claimed` menjadi `true` hanya setelah password baru dan email verified selesai.)*

### 8. `POST /api/users/email-verification/request`
Meminta kode verifikasi 6 digit untuk email baru (claim account maupun ganti email). Email baru disimpan sebagai `pending_email`, email lama tetap aktif sampai kode valid.
- **Akses**: Terautentikasi (`requireAuth`, termasuk token onboarding)
- **Rate Limit**: 5 request per 15 menit per user dan per IP. Cooldown kirim ulang 60 detik.
- **Request Body**:
  ```json
  { "email": "baru@example.com" }
  ```
- **Response (200 OK)** *(generik, tidak membocorkan apakah email sudah dipakai)*:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Verification code sent if the email is available",
    "data": { "expires_in_seconds": 600, "resend_after_seconds": 60 }
  }
  ```

### 9. `POST /api/users/email-verification/confirm`
Mengonfirmasi kode verifikasi email. Kode kedaluwarsa 10 menit dan maksimal 5 percobaan.
- **Akses**: Terautentikasi (`requireAuth`, termasuk token onboarding)
- **Request Body**:
  ```json
  { "code": "123456" }
  ```
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Email verified",
    "data": {
      "email": "baru@example.com",
      "email_verified": true,
      "is_claimed": true
    }
  }
  ```
- **Error Khusus**:
  - `400 Bad Request`: Kode salah, kedaluwarsa, atau challenge dibatalkan setelah 5 percobaan.
  - `429 Too Many Requests`: Melebihi rate limit.

### 10. `GET /api/users/me/export` (Kepatuhan UU PDP)
Mengunduh salinan arsip data pribadi dalam format JSON terenkripsi/terbaca.
- **Akses**: Terautentikasi (`requireAuth`)
- **Response (200 OK)**: Seluruh metadata profil, relasi kehadiran, dan poin.

### 11. `POST /api/users/me/delete-account` (Hak Penghapusan Akun)
Menghapus permanen akun atas permintaan mandiri.
- **Akses**: Terautentikasi (`requireAuth`)
- **Request Body**:
  ```json
  {
    "password": "Password123!",
    "confirmation": "DELETE"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Akun Anda telah berhasil dihapus secara permanen.",
    "data": null
  }
  ```

---

## Modul 3: Beranda / Dashboard (`/api/home`)

Pusat komando terpadu yang menggabungkan informasi profil ringkas, streak mingguan, acara terdekat sesuai visibilitas role, dan mutasi aktivitas terakhir dalam satu request berkecepatan tinggi.

### 1. `GET /api/home`
- **Akses**: Terautentikasi (`requireAuth`)
- **Response (200 OK)**:
  ```json
  {
    "profile": {
      "id": "usr_abc123",
      "name": "Budi Santoso",
      "role": "member",
      "user_number": 2026102301,
      "points": 350
    },
    "streak": {
      "current_streak": 4,
      "longest_streak": 12,
      "last_attended": "2026-09-13T09:30:00.000Z"
    },
    "events": [
      {
        "id": "evt_sunday_01",
        "title": "Kebaktian Remaja Minggu Pagi",
        "location": "Dhammasala Utama",
        "event_date": "2026-09-20T09:00:00.000Z",
        "event_type": "rutin"
      }
    ],
    "activities": [
      {
        "event_id": "evt_sunday_prev",
        "event_title": "Kebaktian Remaja Minggu Lalu",
        "scanned_at": "2026-09-13T09:15:22.000Z",
        "points": 50
      }
    ]
  }
  ```

---

## Modul 4: Acara & Presensi (`/api/events`)

Manajemen siklus acara vihara, penjadwalan, validasi tanggal pelaksanaan, Action Buttons (`scheduled`, `active`, `closed`, `cancel`), scanning berkelanjutan anti-race condition, dan rekap presensi.

### 1. `GET /api/events`
Mengambil daftar acara. Member hanya melihat acara dengan visibilitas `all` / `member`.
- **Akses**: Terautentikasi (`requireAuth`)
- **Query Parameters**:
  - `page` (number, default: 1)
  - `limit` (number, default: 20, max: 50)
  - `status` (string, opsional: `scheduled`, `active`, `closed`, `cancel`)
  - `event_type_id` (string, opsional)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Daftar acara berhasil diambil",
    "data": [
      {
        "id": "evt_sunday_01",
        "title": "Kebaktian Remaja Minggu Pagi",
        "description": "Kebaktian rutin mingguan dan sharing dhamma.",
        "location": "Dhammasala Utama",
        "event_date": "2026-10-25T09:00:00.000Z",
        "event_type_id": "typ_rutin_01",
        "season_id": "sea_2026_q3",
        "status": "scheduled",
        "visibility": "all",
        "target_roles": ["member", "activist", "organizer"],
        "counts_toward_streak": true,
        "point_reward": 50,
        "max_late_minutes": 30,
        "late_penalty_points": 15
      }
    ]
  }
  ```

### 2. `GET /api/events/:id`
Mengambil detail satu acara secara lengkap.
- **Akses**: Terautentikasi (`requireAuth`, dengan server-side visibility guard: `404 Not Found` jika role tidak berhak)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Detail event berhasil diambil",
    "data": {
      "id": "evt_sunday_01",
      "title": "Kebaktian Remaja Minggu Pagi",
      "description": "Kebaktian rutin mingguan dan sharing dhamma.",
      "location": "Dhammasala Utama",
      "event_date": "2026-10-25T09:00:00.000Z",
      "event_type_id": "typ_rutin_01",
      "season_id": "sea_2026_q3",
      "status": "scheduled",
      "visibility": "all",
      "counts_toward_streak": true,
      "point_reward": 50,
      "max_late_minutes": 30,
      "late_penalty_points": 15
    }
  }
  ```

### 3. `POST /api/events`
Membuat acara baru.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Validasi Server-Side**:
  - `event_date`: Wajib DateTime ISO dan harus **`event_date >= current date`** (waktu server saat request diterima). Jika lampau, menolak dengan `400 Bad Request`.
- **Request Body**:
  ```json
  {
    "title": "Pekan Penghayatan Dhamma 2026",
    "description": "Retreat meditasi dan pendalaman sutta 3 hari.",
    "location": "Bhavana Center",
    "event_date": "2026-11-15T08:00:00.000Z",
    "event_type_id": "typ_khusus_02",
    "season_id": "sea_2026_q4",
    "visibility": "all",
    "counts_toward_streak": true,
    "point_reward": 100,
    "max_late_minutes": 30,
    "late_penalty_points": 15
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "status": "success",
    "code": 201,
    "message": "Event berhasil dibuat",
    "data": {
      "id": "evt_new_01",
      "status": "scheduled"
    }
  }
  ```
- **Error (400 Bad Request)**:
  ```json
  {
    "status": "error",
    "code": 400,
    "message": "Event date cannot be in the past"
  }
  ```

### 4. `PUT /api/events/:id`
Memperbarui informasi acara yang telah ada (tidak dapat mengubah status acara).
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Response (200 OK)**: Objek acara yang diperbarui.

### 5. `PATCH /api/events/:id/status` (Action Button Endpoint)
Memperbarui status siklus acara secara aman: `scheduled` → `active` → `closed`, `cancel`, atau reschedule dari `cancel` $\rightarrow$ `scheduled`.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Request Body (Mulai Acara)**:
  ```json
  {
    "status": "active"
  }
  ```
  *(Validasi Mulai Acara: Event tidak boleh diaktifkan jika tanggal saat ini sudah melewati tanggal pelaksanaan event (`current date > event.event_date`); aktivasi diizinkan selama `current date <= event.event_date`).*
- **Request Body (Reschedule Event dari `cancel` ke `scheduled`)**:
  ```json
  {
    "status": "scheduled",
    "event_date": "2026-11-20T09:00:00.000Z"
  }
  ```
  *(Validasi Reschedule: `event_date` wajib disertakan dan harus `>= current date`).*
- **Response (200 OK - Start Event)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Event started successfully and attendance session is now active",
    "data": {
      "id": "evt_sunday_01",
      "status": "active"
    }
  }
  ```
- **Response (200 OK - Close & Finalize Event)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Event closed successfully and attendance points distributed",
    "data": {
      "id": "evt_sunday_01",
      "status": "closed",
      "total_attendees": 42,
      "points_distributed": true
    }
  }
  ```
- **Response (200 OK - Reschedule Event)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Event rescheduled successfully",
    "data": {
      "id": "evt_sunday_01",
      "status": "scheduled",
      "event_date": "2026-11-20T09:00:00.000Z"
    }
  }
  ```
- **Error (400 Bad Request - Event Kadaluwarsa / Tanggal Terlewati)**:
  ```json
  {
    "status": "error",
    "code": 400,
    "message": "Event cannot be activated because its scheduled date has already passed"
  }
  ```

### 6. `POST /api/events/:id/attendances`
Mencatat presensi jemaat oleh panitia di lokasi (via scan QR statis kartu jemaat atau input nomor anggota `userNumber` manual).
- **Akses**: **Eksklusif Organizer & Admin** (`requireRole("organizer", "admin")`) — *activist dilarang*.
- **Aturan**: Acara harus berstatus `active`. Poin jemaat belum bertambah (`is_finalized: false`).
- **Request Body**:
  ```json
  {
    "user_number": "202610230001",
    "method": "qr"
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "status": "success",
    "code": 201,
    "message": "Attendance drafted successfully",
    "data": {
      "attendance_id": "att_001",
      "user_id": "usr_abc123",
      "name": "Budi Santoso",
      "user_number": "202610230001",
      "is_late": false,
      "late_penalty_applied": 0,
      "points_earned": 50,
      "is_finalized": false,
      "scanned_at": "2026-10-25T09:12:45.000Z"
    }
  }
  ```
- **Error (409 Conflict)**:
  ```json
  {
    "status": "error",
    "code": 409,
    "message": "Peserta sudah tercatat hadir"
  }
  ```
- **Error (404 Not Found)**:
  ```json
  {
    "status": "error",
    "code": 404,
    "message": "User with specified user number not found"
  }
  ```

### 7. `GET /api/events/:id/attendances`
Mengambil rekap dan daftar seluruh peserta yang hadir pada acara tertentu.
- **Akses**: **Hanya Organizer & Admin** (`requireRole("organizer", "admin")`) — *activist dilarang*.
- **Query Parameters**: `page` (default: 1), `limit` (default: 50, max: 100)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Daftar kehadiran berhasil diambil",
    "data": {
      "event_id": "evt_sunday_01",
      "total_attended": 42,
      "is_finalized": false,
      "attendances": [
        {
          "attendance_id": "att_001",
          "user_id": "usr_abc123",
          "name": "Budi Santoso",
          "user_number": "202610230001",
          "role": "member",
          "school": "SMA Negeri 1 Jakarta",
          "method": "qr",
          "is_late": false,
          "badge_activity": "MC",
          "scanned_at": "2026-10-25T09:12:45.000Z"
        }
      ]
    }
  }
  ```

### 8. `DELETE /api/events/:id/attendances/:userId`
Membatalkan / menghapus catatan presensi peserta tertentu dari event yang sedang berjalan (sebelum `closed`).
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Presensi peserta berhasil dibatalkan",
    "data": {
      "user_id": "usr_abc123"
    }
  }
  ```

### 8B. `PATCH /api/events/:id/attendances/:userId/waive-late`
Menghapus status terlambat (*waive late penalty*) pada presensi draft sebelum event difinalisasi (`!isClosed`).
- **Akses**: **Eksklusif Admin** (`requireRole("admin")`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Late status removed and penalty restored",
    "data": {
      "attendance_id": "att_001",
      "user_id": "usr_abc123",
      "is_late": false,
      "late_penalty_applied": 0,
      "points_earned": 50
    }
  }
  ```

### 9. `DELETE /api/events/:id`
Menghapus acara secara permanen dari sistem.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Event berhasil dihapus"
  }
  ```

---

## Modul 5: Papan Peringkat / Leaderboard (`/api/leaderboard`)

Sistem peringkat gamifikasi komunitas vihara berbasis snapshot berkecepatan tinggi ($O(1)$) untuk mencegah beban komputasi berlebih.

### 1. `GET /api/leaderboard`
Mengambil data papan peringkat komunitas berdasarkan metrik dan periode tertentu (default Top 10: podium `#1–#3` dan list `#4–#10`; jika peringkat user `> 10`, dirender di bagian bawah setelah rank `#10` via `my_rank`).
- **Akses**: Opsional / Terautentikasi (`optionalAuth` / `requireAuth`)
- **Query Parameters**:
  - `metric` (`points` | `attendance`, default: `points`)
  - `period` (`custom` | `semester` | `annual` atau `id`/`code` musim arsip, opsional)
  - `roles` (comma-separated: `umat,aktivis,pengurus`, opsional)
  - `limit` (number, default: `10`, max: `100`)
  - `refresh` (`true` | `false`, opsional): Khusus pengurus/admin untuk memicu kalkulasi ulang snapshot secara paksa.
- **Response (200 OK)**:
  ```json
  {
    "entries": [
      {
        "rank": 1,
        "user_id": "usr_abc123",
        "username": "budi_santoso",
        "name": "Budi Santoso",
        "initials": "BS",
        "user_number": 2026102301,
        "role": "member",
        "value": 450
      }
    ],
    "my_rank": {
      "rank": 15,
      "value": 120,
      "is_in_top": false,
      "username": "siti_rahma",
      "name": "Siti Rahma",
      "initials": "SR",
      "role": "member"
    },
    "season": {
      "id": "sea_2026_q3",
      "name": "Musim Vassa 2026",
      "start_date": "2026-07-01T00:00:00.000Z",
      "end_date": "2026-09-30T23:59:59.000Z",
      "target_attendance": 500
    },
    "available_periods": [
      {
        "id": "sea_2026_q3",
        "key": "custom",
        "name": "Musim Vassa 2026",
        "code": "VASSA-2026",
        "start_date": "2026-07-01T00:00:00.000Z",
        "end_date": "2026-09-30T23:59:59.000Z",
        "days_left": 18,
        "target_attendance": 500,
        "is_active": true,
        "is_custom": true
      }
    ],
    "archived_periods": [
      {
        "id": "sea_2025_vassa",
        "key": "custom",
        "name": "Vassa Retreat 2025",
        "code": "VASSA-2025",
        "start_date": "2025-07-01T00:00:00.000Z",
        "end_date": "2025-09-30T23:59:59.000Z",
        "days_left": 0,
        "target_attendance": 250,
        "is_active": false,
        "is_custom": true,
        "is_archived": true
      }
    ],
    "active_period": {
      "id": "sea_2026_q3",
      "key": "custom",
      "name": "Musim Vassa 2026",
      "code": "VASSA-2026",
      "start_date": "2026-07-01T00:00:00.000Z",
      "end_date": "2026-09-30T23:59:59.000Z",
      "days_left": 18,
      "target_attendance": 500,
      "is_active": true,
      "is_custom": true
    },
    "community_goal": {
      "current": 385,
      "target": 500,
      "label": "Target Absensi Komunitas Vihara"
    },
    "calculated_at": "2026-09-13T20:00:00.000Z"
  }
  ```

### 2. `GET /api/leaderboard/debug`
Melihat status agregasi database pengguna dan cache snapshot (Khusus audit sistem).
- **Akses**: Khusus Super Administrator (`requireRole("admin")`)
- **Response (200 OK)**: Status dump penghitungan leaderboard.

---

## Modul 6: Manajemen Umat & Tim (`/api/people`)

Direktori keanggotaan jemaat (*People Management*) dan prapendaftaran anggota (*pre-provisioning*) dengan kredensial otomatis. Aktivasi akun berjalan lewat login pertama, ganti password, dan verifikasi email (lihat `prd-sekkha/peoples/people-management.md`). Mekanisme claim PIN dan account linking dihapus.

### 1. `GET /api/people/members`
Mencari dan menampilkan daftar anggota jemaat komunitas.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Query Parameters**:
  - `search` (string): Pencarian nama, username, nomor anggota (`yyyymmddnn`), sekolah, atau email.
  - `claimed_status` (`all` | `claimed` | `unclaimed`, default: `all`)
  - `role` (`all` | `member` | `activist` | `organizer` | `admin`, default: `all`)
  - `cursor` (string, optional): ID member terakhir untuk cursor-based infinite scroll (lebih efisien untuk halaman dalam; saat diisi, query `countByRole`/`countByClaimStatus` dilewati).
  - `page` (number, default: 1, diabaikan saat `cursor` diisi)
  - `limit` (number, default: 20, max: 100)
- **Response (200 OK)**:
  ```json
  {
    "data": [
      {
        "id": "usr_abc123",
        "name": "Budi Santoso",
        "username": "budi48291",
        "user_number": 2026102301,
        "role": "member",
        "school": "SMA Negeri 1 Jakarta",
        "class_grade": "11",
        "is_claimed": true,
        "points": 350,
        "streak": 4,
        "created_at": "2026-10-23T10:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 142,
      "total_pages": 8,
      "has_more": true,
      "next_cursor": "usr_abc123"
    },
    "has_more": true,
    "next_cursor": "usr_abc123"
  }
  ```

### 2. `GET /api/people/members/:id`
Mengambil rekam jejak mendalam dari salah satu jemaat secara **lazy (on-click)** saat membuka halaman detail (`/people/:id`). Endpoint listing (`GET /api/people/members`) tidak memuat PII sensitif, poin, maupun riwayat absensi.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Response (200 OK)**: Objek profil anggota lengkap (`email`, `school`, `points`, `total_attendances`) dengan daftar `attendances` yang **dibatasi maksimal 5 event terakhir** (`take: 5`, terurut `scannedAt DESC`) agar payload ringan.

### 3. `POST /api/people/members`
Menambahkan data profil jemaat baru secara pra-registrasi (*pre-provisioning*) oleh organizer/admin. Sistem otomatis menetapkan `role: "member"` sebagai default, memvalidasi `school_id` ke Master Data Schools aktif, serta men-generate `user_number` (`yyyymmddnum`), `username` (nama normalized + angka random), dan password dummy (`sekkha` + 5 angka random + `puggala`, disimpan hashed).
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Request Body**:
  ```json
  {
    "name": "Siti Rahma",
    "school_id": "sch_12345"
  }
  ```
- **Response (201 Created)** *(satu-satunya response yang memuat `temporary_password`, tidak dapat diambil ulang)*:
  ```json
  {
    "status": "success",
    "code": 201,
    "message": "People created",
    "data": {
      "id": "usr_def456",
      "user_number": 2026102302,
      "username": "siti73104",
      "temporary_password": "sekkha73104puggala",
      "email": null,
      "role": "member",
      "is_claimed": false
    }
  }
  ```

### 4. `PUT /api/people/members/:id`
Memperbarui data atau role anggota jemaat lain.
- **Akses**: Khusus Super Administrator (`requireRole("admin")`)
  - *Guard Pengurus (`organizer`)*: Ditolak `403 Forbidden` (Pengurus bersifat read-only terhadap data akun yang sudah ada dan tidak boleh mengubah data maupun role siapapun).
  - *Guard Perlindungan Diri (`Self-Protection`)*: Ditolak `403 Forbidden` jika `id === currentUser.userId` (bahkan `admin` dilarang mengubah role atau data miliknya sendiri via modul People; gunakan `/api/users/me`).
- **Response (200 OK)**: Objek anggota yang telah diperbarui.

### 5. `DELETE /api/people/members/:id`
Menghapus akun anggota lain dari database.
- **Akses**: Khusus Super Administrator (`requireRole("admin")`)
  - *Guard Pengurus (`organizer`)*: Ditolak `403 Forbidden` (termasuk jika mencoba menghapus akun miliknya sendiri).
  - *Guard Perlindungan Diri (`Self-Deletion`)*: Ditolak `400 Bad Request` (`"You cannot delete your own account."`) jika `admin` mencoba menghapus akunnya sendiri.
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Anggota berhasil dihapus."
  }
  ```

### 6. `POST /api/people/members/:id/reset-temporary-password` *(alias: `/reset-password`)*
Menerbitkan ulang temporary password (`sekkha#####puggala`) untuk anggota yang belum claim. Password lama langsung invalid.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Guards**:
  - Hanya untuk `is_claimed: false` (jika sudah ter-claim, mengembalikan `400 Bad Request` / `ACCOUNT_ALREADY_CLAIMED`).
  - Ditolak `403 Forbidden` jika mencoba mereset akun sendiri (`id === currentUser.userId`).
  - Ditolak `403 Forbidden` jika `organizer` mencoba mereset temporary password akun `organizer` atau `admin`.
- **Response (200 OK)** *(password hanya tampil sekali)*:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Temporary password reset successfully",
    "data": {
      "id": "usr_def456",
      "user_number": 2026102302,
      "username": "siti73104",
      "name": "Siti Rahma",
      "temporary_password": "sekkha18462puggala"
    }
  }
  ```

### 7. `GET /api/people/members/similar` *(alias: `/api/people/similar`)*
Mengambil daftar kandidat anggota eksisting dengan nama mirip untuk tampilan info non-blocking saat *pre-provisioning* member baru dan *Manual Entry* absensi.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Query Parameters**:
  - `name` (string, wajib, min 2, max 100)
  - `limit` (number, opsional, default: `5`, hard max: `5`)
- **Response (200 OK)** *(ringan, tanpa dekripsi PII sensitif)*:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Similar members retrieved successfully",
    "data": {
      "items": [
        {
          "id": "usr_123",
          "user_number": 2026102401,
          "username": "budi1492",
          "name": "Budi Santoso",
          "role": "member",
          "is_claimed": false,
          "school": "SMA Tri Ratna",
          "similarity_score": 92
        }
      ],
      "total": 1
    }
  }
  ```

---

## Modul 7: Analitik Pengurus & Contributor Insights (`/api/pengurus`)

Dashboard analitik terpadu (`/insight`) untuk memantau retensi jemaat, tren kehadiran komunitas, serta distribusi beban penugasan pelayanan ibadah (*Seva Contributor Board*).

> **Catatan**: Fitur *Pastoral Recency Alerts* ditangguhkan ke perencanaan masa depan (*Post-MVP Roadmap*) per prinsip YAGNI (lihat dokumen PRD [pengurus-analytics-and-pastoral.md](file:///c:/Users/ferdi/Documents/ferdinand_dev/PersonalProject/sekkhaApps/prd-sekkha/pengurus/pengurus-analytics-and-pastoral.md) Bagian 6).

### 1. `GET /api/pengurus/insight`
Mengambil data analitik komprehensif kehadiran vihara, tren periode, retensi jemaat, perbandingan tahunan, serta segmentasi masa keanggotaan (*tenure*).
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Query Parameters**:
  - `timeUnit` (`year` | `month`, default: `year`)
  - `primaryYear` (number, default: tahun berjalan)
  - `primaryMonth` (number, default: bulan berjalan)
  - `isComparisonEnabled` (`true` | `false`)
  - `compareYear` (number, opsional)
  - `segmentFilter` (`all` | `member` | `activist` | `organizer`, default: `all`)
  - `eventCategoryFilter` (string, default: `all`)
- **Response (200 OK)**:
  ```json
  {
    "timeUnit": "year",
    "isComparisonEnabled": false,
    "segmentFilter": "all",
    "summary": {
      "totalActiveMembers": {
        "value": 115,
        "deltaText": "+8%",
        "isPositive": true,
        "description": "Dibandingkan Tahun Lalu"
      },
      "avgAttendanceRate": {
        "value": "78%",
        "deltaText": "+5%",
        "isPositive": true,
        "description": "Konsistensi kehadiran umat"
      },
      "retentionRate": {
        "value": "86%",
        "deltaText": "+2.4%",
        "isPositive": true,
        "description": "Umat aktif berulang"
      },
      "atRiskMembersCount": {
        "value": 9,
        "deltaText": "-2 org",
        "isPositive": true,
        "description": "Perlu intervensi & follow-up"
      }
    },
    "trendChartData": [
      { "label": "Jan", "2026": 85 },
      { "label": "Feb", "2026": 92 },
      { "label": "Mar", "2026": 105 }
    ],
    "silentChurnHealth": {
      "totalMembers": 142,
      "normalCount": 110,
      "warningCount": 18,
      "atRiskCount": 9,
      "lostCount": 5,
      "normalPercent": 77
    },
    "tenureBreakdown": [
      { "label": "< 3 Bulan", "count": 25, "percentage": 18, "color": "#3B82F6" },
      { "label": "3 - 12 Bulan", "count": 65, "percentage": 46, "color": "#10B981" },
      { "label": "1 - 2 Tahun", "count": 35, "percentage": 25, "color": "#F59E0B" },
      { "label": "> 2 Tahun", "count": 17, "percentage": 11, "color": "#8B5CF6" }
    ]
  }
  ```

---

## Modul 8: Master Data Sekolah (`/api/schools`)

Manajemen master institusi pendidikan jemaat remaja serta statistik persebaran siswa.

### 1. `GET /api/schools`
Mencari dan menampilkan daftar sekolah master (status default: `active`).
- **Akses**: Publik
- **Query Parameters**:
  - `search` (string, opsional): Pencarian nama sekolah.
  - `status` (string, opsional: `active`, `pending`, `cancel` — default: `active`)
  - `limit` (number, default: 100, max: 200)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Daftar sekolah berhasil diambil",
    "data": [
      {
        "id": "sch_12345",
        "name": "SMA Negeri 1 Jakarta",
        "status": "active",
        "user_count": 28
      },
      {
        "id": "sch_67890",
        "name": "Universitas Bunda Mulia",
        "status": "active",
        "user_count": 14
      }
    ]
  }
  ```

### 2. `GET /api/schools/stats`
Mengambil ringkasan statistik persebaran jemaat remaja per sekolah dan total kehadiran gabungan.
- **Akses**: Publik (Rate Limit: 30 req/menit per IP, Cache: 300 detik)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Statistik sekolah berhasil diambil",
    "data": {
      "total_schools": 35,
      "total_students": 142,
      "schools": [
        {
          "id": "sch_12345",
          "name": "SMA Negeri 1 Jakarta",
          "status": "active",
          "user_count": 28,
          "total_points": 1450,
          "total_attendances": 85
        }
      ]
    }
  }
  ```

### 3. `POST /api/schools`
Menambahkan sekolah baru ke master data.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Request Body**:
  ```json
  {
    "name": "Universitas Bina Nusantara"
  }
  ```
- **Response (201 Created)**: Objek sekolah baru (`status: active`).

### 4. `PUT /api/schools/:id`
Memperbarui data nama atau status sekolah.
- **Akses**: Organizer & Admin (`requireRole("organizer", "admin")`)
- **Request Body**:
  ```json
  {
    "name": "Universitas Bina Nusantara",
    "status": "active"
  }
  ```
- **Response (200 OK)**: Objek sekolah yang diperbarui.

### 5. `DELETE /api/schools/:id`
Menghapus sekolah dari master data.
- **Akses**: Khusus Super Administrator (`requireRole("admin")`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Sekolah berhasil dihapus"
  }
  ```

---

## Modul 9: Konfigurasi & Master Data (`/api/configure`)

Manajemen konfigurasi sistem master vihara: kategori acara (*event types*), peran aktivitas jemaat (*badge activities*), ambang batas (*thresholds*), musim (*seasons*), dan aturan poin (*point rules*).

> **Hak Akses Khusus Modul Configure:**
> - Seluruh endpoint `GET`: Dapat diakses oleh **`organizer`** dan **`admin`**.
> - Seluruh endpoint mutasi (`POST`, `PUT`, `DELETE`): Dibatasi khusus untuk **`admin`**. Permintaan dari `organizer` akan menghasilkan error `403 Forbidden`.

---

### 9.1. Kategori Acara (`/api/configure/event-types`)

#### `GET /api/configure/event-types`
- **Query Parameters**: `is_active` (`true` | `false`, opsional), `search` (opsional), `page` (default `1`, opsional), `limit` / `page_size` (opsional, maks `200`; dropdown filter kategori event menggunakan `limit=5`), `paginated` (`"true"` untuk envelope `{ items, total, page, limit, total_pages, has_more }`).
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Daftar tipe event berhasil diambil",
    "data": [
      {
        "id": "typ_rutin_01",
        "code": "rutin",
        "name": "Kebaktian Rutin Remaja",
        "description": "Kegiatan rutin kebaktian hari Minggu",
        "default_point_reward": 50,
        "apply_late_penalty": true,
        "default_max_late_minutes": 30,
        "default_late_penalty_points": 15,
        "default_visibility": "all",
        "default_target_roles": ["member", "activist", "organizer"],
        "counts_toward_streak": true,
        "is_active": true
      },
      {
        "id": "typ_khusus_02",
        "code": "special",
        "name": "Perayaan Hari Besar / Retreat",
        "description": "Waisak, Kathina, Asadha, atau Retreat",
        "default_point_reward": 100,
        "apply_late_penalty": true,
        "default_max_late_minutes": 30,
        "default_late_penalty_points": 15,
        "default_visibility": "all",
        "default_target_roles": ["member", "activist", "organizer"],
        "counts_toward_streak": false,
        "is_active": true
      }
    ]
  }
  ```

#### `POST /api/configure/event-types`
- **Request Body**:
  ```json
  {
    "label": "Workshop & Pelatihan",
    "color": "#4262FF",
    "description": "Kelas keterampilan dan kepemimpinan pemuda",
    "default_point_reward": 75,
    "apply_late_penalty": true,
    "default_max_late_minutes": 30,
    "default_late_penalty_points": 15,
    "default_target_roles": ["activist", "organizer"],
    "counts_toward_streak": false,
    "is_active": true
  }
  ```
- **Response (201 Created)**: Objek tipe event baru.

#### `PUT /api/configure/event-types/:id`
- **Request Body**: Field yang ingin diperbarui.
- **Response (200 OK)**: Objek tipe event yang diperbarui.

#### `DELETE /api/configure/event-types/:id`
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Tipe event berhasil dihapus"
  }
  ```

---

### 9.2. Peran & Penugasan Aktivitas (`/api/configure/badge-activities`)

Manajemen master peran pelayanan jemaat pada kegiatan vihara (MC, Puja Leader, Musician, dll).

#### `GET /api/configure/badge-activities`
- **Query Parameters**: `is_active` (`true` | `false`, opsional), `search` (string, opsional), `page` (default `1`, opsional), `limit` / `page_size` (opsional, maks `200`; picker peran attendance menggunakan `limit=5`), `paginated` (`"true"` untuk envelope `{ items, total, page, limit, total_pages, has_more }`).
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Daftar badge activity berhasil diambil",
    "data": [
      {
        "id": "bac_mc_01",
        "code": "mc",
        "name": "Master of Ceremony (MC)",
        "description": "Memandu dan memimpin jalannya susunan acara kegiatan",
        "point_bonus": 30,
        "color": "#3B82F6",
        "is_active": true
      },
      {
        "id": "bac_puja_02",
        "code": "puja-leader",
        "name": "Pemimpin Puja",
        "description": "Memimpin pembacaan paritta dan doa kebaktian",
        "point_bonus": 30,
        "color": "#10B981",
        "is_active": true
      },
      {
        "id": "bac_music_03",
        "code": "musician",
        "name": "Pemusik / Pengiring",
        "description": "Mengiringi lagu buddhis dan instrumen puja",
        "point_bonus": 30,
        "color": "#F59E0B",
        "is_active": true
      }
    ]
  }
  ```

#### `POST /api/configure/badge-activities`
- **Akses**: Admin Only (`requireRole("admin")`)
- **Request Body**:
  ```json
  {
    "name": "Multimedia & Sound",
    "description": "Mengoperasikan slide presentasi dan sound system",
    "point_bonus": 30,
    "color": "#8B5CF6",
    "is_active": true
  }
  ```
- **Response (201 Created)**: Objek badge activity baru (kode otomatis di-generate).

#### `PUT /api/configure/badge-activities/:id`
- **Akses**: Admin Only (`requireRole("admin")`)
- **Response (200 OK)**: Objek badge activity yang diperbarui.

#### `DELETE /api/configure/badge-activities/:id`
- **Akses**: Admin Only (`requireRole("admin")`)
- **Response (200 OK)**:
  ```json
  {
    "status": "success",
    "code": 200,
    "message": "Badge activity berhasil dihapus"
  }
  ```

---

### 9.3. Ambang Batas / Thresholds (`/api/configure/threshold`)

Mengatur ambang batas parameter peringatan dini *consecutive missed events* dan deteksi jemaat pasif (*churned*).

#### `GET /api/configure/threshold`
- **Response (200 OK)**:
  ```json
  {
    "warningConsecutiveMissed": 2,
    "atRiskConsecutiveMissed": 3,
    "lostConsecutiveMissed": 4,
    "churnedDaysThreshold": 60
  }
  ```

#### `PUT /api/configure/threshold`
- **Request Body**:
  ```json
  {
    "warningConsecutiveMissed": 2,
    "atRiskConsecutiveMissed": 3,
    "lostConsecutiveMissed": 4,
    "churnedDaysThreshold": 45
  }
  ```
- **Response (200 OK)**: Objek threshold yang diperbarui.

---

### 9.4. Musim Papan Peringkat / Seasons (`/api/configure/seasons`)

#### `GET /api/configure/seasons`
- **Response (200 OK)**:
  ```json
  [
    {
      "id": "sea_2026_q3",
      "name": "Musim Vassa 2026",
      "start_date": "2026-07-01T00:00:00.000Z",
      "end_date": "2026-09-30T23:59:59.000Z",
      "target_attendance": 500,
      "is_active": true,
      "total_attendances": 385
    }
  ]
  ```

#### `POST /api/configure/seasons`
- **Request Body**:
  ```json
  {
    "name": "Musim Kathina 2026",
    "start_date": "2026-10-01T00:00:00.000Z",
    "end_date": "2026-12-31T23:59:59.000Z",
    "target_attendance": 600,
    "is_active": false
  }
  ```
- **Response (201 Created)**: Objek season baru yang berhasil dibuat.

#### `PUT /api/configure/seasons/:id`
- **Request Body**: Field season yang ingin diperbarui.
- **Response (200 OK)**: Objek season yang diperbarui.

#### `DELETE /api/configure/seasons/:id`
- **Response (200 OK)**: `{ "success": true }`

#### `POST /api/configure/seasons/:id/activate`
Mengaktifkan season bersangkutan dan otomatis menonaktifkan season aktif lainnya. Papan peringkat komunitas akan beralih merujuk ke rentang tanggal season ini.
- **Response (200 OK)**:
  ```json
  {
    "id": "sea_2026_q4",
    "name": "Musim Kathina 2026",
    "is_active": true
  }
  ```

---

### 9.5. Aturan Poin Master (`/api/configure/point-rules`)

Mengatur alokasi poin reward dinamis untuk aturan gamifikasi otomatis sistem (streak konsistensi 4 minggu berturut-turut dan bonus sambutan akun terklaim). Poin presensi event dikelola langsung di Event Types (`/api/configure/event-types`).

#### `GET /api/configure/point-rules`
- **Response (200 OK)**:
  ```json
  [
    {
      "id": "rul_01",
      "code": "streak_monthly_bonus",
      "label": "4-Week Attendance Streak",
      "points": 50,
      "category": "streak",
      "description": "Appreciation bonus for maintaining active attendance for 4 consecutive weeks.",
      "is_active": true
    },
    {
      "id": "rul_02",
      "code": "first_attendance_bonus",
      "label": "First Visit Welcome (Claimed Members)",
      "points": 50,
      "category": "general",
      "description": "One-time welcome reward granted upon first verified attendance exclusively for claimed member accounts (isClaimed: true).",
      "is_active": true
    }
  ]
  ```

#### `PUT /api/configure/point-rules/:id`
- **Request Body**:
  ```json
  {
    "points": 60,
    "label": "Poin Presensi Rutin Minggu",
    "is_active": true
  }
  ```
- **Response (200 OK)**: Objek point rule yang telah diperbarui.
