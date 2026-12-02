# PRD: Season-Based Leaderboard System — Sekkha Apps

| Metadata | Detail |
| --- | --- |
| **Dokumen** | Product Requirement Document (PRD) |
| **Fitur** | Papan Peringkat Musiman (Seasonal Leaderboard & Seva Appreciation) |
| **Domain** | `leaderboard` / `gamification` / `seasons` |
| **Aplikasi** | Sekkha Apps (Frontend & Backend) |
| **Versi** | 2.0.0 (Unified & Seasons-Integrated) |
| **Status** | Approved / Ready for Development |
| **Referensi Terkait** | `prd-sekkha/configure/seasons.md`, `prd-sekkha/configure/pointRules.md`, `prd-sekkha/configure/masterdata/badgeActivity.md` |

---

## 1. Ringkasan Eksekutif & Tujuan

Leaderboard adalah wadah **kompetisi sehat dan apresiasi dedikasi jemaat** berbasis perolehan poin kehadiran dan pelayanan kebaktian. Sistem leaderboard dirancang dengan prinsip:
1. **Berbasis Musim (Season-Based Zero Reset)**: Peringkat dihitung murni berdasarkan transaksi poin yang terjadi dalam rentang tanggal musim bersangkutan `[start_date, end_date]`. Setiap musim baru dimulai, semua jemaat berkompetisi kembali dari 0 poin tanpa menghapus catatan historis sebelumnya.
2. **Filter Periode dan Kelompok**. Satu tombol **Filter** membuka periode aktif, arsip, dan pilihan kelompok yang tersedia bagi pengguna. **Karma Points** dan **Check-ins** tetap tampil di halaman utama.
3. **Rank Seri dan Podium**. Skor sama berbagi rank dengan urutan seperti #1, #2, #2, #3. Setiap rank #1–#3 yang tampil memiliki satu pilar dengan avatar seluruh peserta rank tersebut yang masuk daftar.
4. **Sepuluh Peserta dan Posisi Pribadi**. Daftar utama memuat maksimal sepuluh peserta. Pengguna dalam daftar ditandai **YOU** di tempatnya. Pengguna lain dalam kelompok yang dipilih melihat satu kartu **YOU** di bawah daftar dengan rank aslinya.
5. **Anti-Inflasi & Tanpa Pengali Badge**: Poin didasarkan secara murni pada presensi terverifikasi (50-70 Pts) dan tugas pelayanan ibadah resmi (+30 Pts per `badge_activities`). Seluruh gamifikasi badge dan level artifisial telah dieliminasi.

---

## 2. Definisi Role & Aksesibilitas

Leaderboard dapat diakses oleh seluruh jemaat dan pengurus yang telah login: `member`, `activist`, `organizer`, `admin`.

| Role | Akses Leaderboard | Tampilan Khusus |
| --- | :---: | --- |
| `member` | v | Melihat peringkat sesama member dan posisi pribadi. |
| `activist` | v | Dapat memfilter member dan activist. |
| `organizer` | v | Dapat memfilter member, activist, dan organizer. Kelompok organizer termasuk admin. |
| `admin` | v | Sama dengan organizer. |

> **Perlindungan Privasi**: Informasi identitas sensitif jemaat (email) serta **nama panjang jemaat tidak dimunculkan** di papan peringkat publik. Demi privasi dan budaya gamifikasi komunitas, leaderboard secara eksklusif menggunakan **Username** (contoh: `@siddhartha`, `@ananda`), Nomor Anggota (`userNumber`), Almamater Sekolah, dan Poin Musim.

---

## 3. Komponen Antarmuka & UX (Clay Design System)

Halaman `/leaderboard` memiliki tata letak responsif:

### 3.1. Header, metrik, dan panel Filter

- Header menampilkan periode, kelompok terpilih, rentang tanggal, dan sisa hari. Pada periode arsip, tampilkan **Archived Season · Final Standings**.
- **Karma Points** menjadi metrik default. **Check-ins** menghitung kehadiran terverifikasi. Kedua metrik memakai rentang periode yang dipilih.
- **Filter** menampilkan periode aktif (custom jika tersedia, Semester, Annual), arsip yang bisa dicari, dan kelompok yang diizinkan. Terapkan pilihan bersama lewat **Apply**. Menutup panel membuang perubahan. Kegagalan pemuatan menampilkan **Try again**. Pembaruan cache berjalan otomatis.

### 3.2. Podium dan rank seri

- Hitung rank setelah filter kelompok, berdasarkan skor menurun. Rank naik satu untuk setiap skor berbeda. Peserta yang seri diurutkan berdasarkan username A–Z. Aturan berlaku untuk kedua metrik dan arsip.
- Untuk masing-masing rank #1–#3, tampilkan satu pilar dengan skor, rank, dan semua avatar yang masuk daftar. Gunakan inisial sebagai cadangan dan username sebagai label aksesibel. Rank pertama di tengah, rank kedua di kiri, dan rank ketiga di kanan.
- Jika grup terpotong di batas daftar, tampilkan **Showing X of Y**, dengan X jumlah avatar yang terlihat dan Y ukuran grup setelah filter.

### 3.3. Batas daftar dan posisi pribadi

- Daftar utama dibatasi 10 peserta. Rank #4 ke bawah ditampilkan sebagai baris yang memuat rank, username, role, dan skor.
- Tampilkan **YOU** sekali. Jika peserta berada di luar daftar, tampilkan kartu inline di bawah daftar dengan rank aslinya, termasuk saat seri dengan peserta yang tampil. Jika kelompok yang dipilih tidak memuat peserta, sembunyikan kartunya.

---

## 4. Spesifikasi Teknis & API Contract

### 4.1. `GET /api/leaderboard`
Mengambil data peringkat leaderboard untuk periode tertentu.
* **Akses**: `requireAuth`.
* **Query Parameters**:
  * `metric` (string: `points` | `attendance`, default: `points`): Metrik pemeringkatan leaderboard musiman.
  * `period` (string, opsional): Dapat berupa periode aktif (`custom` | `semester` | `annual`) maupun `id` / `code` dari musim arsip (`archived_periods`) untuk menginspeksi klasemen & pemenang historis.
  * `roles` (string, opsional): Kelompok yang dipisahkan koma, dengan alias yang sudah didukung.
  * `limit` (number, default: 10, max: 100): Jumlah peserta.
* **Field Tambahan Periode & Arsip dalam Response**:
  * `available_periods`: Daftar tab periode aktif (`custom` / `semester` / `annual`).
  * `archived_periods`: Daftar musim yang telah berakhir dengan `is_archived: true` agar pengguna tetap dapat membuka dan melihat klasemen leaderboard musim sebelumnya.
  * `active_period`: Periode yang sedang ditampilkan (aktif atau arsip).
* **Response (200 OK)**:
  * `entries`: Peserta dalam batas `limit`, dengan `rank`, `value`, dan `group_size`. `group_size` menghitung seluruh peserta dengan skor sama setelah filter kelompok.
  * `my_rank`: Rank dan skor pengguna dalam kelompok, beserta `is_in_top` yang menandai apakah pengguna berada dalam batas jumlah peserta. Nilainya `null` jika pengguna tidak termasuk kelompok.
  * `season`, `community_goal`, dan `calculated_at` berisi metadata periode, target kehadiran, dan waktu perhitungan.

---

## 5. Kinerja & Caching (Redis Strategy)

1. **Big-O Aggregation**:
   - Kalkulasi poin musiman diagregasi langsung dari tabel `point_transactions` dengan filter rentang waktu:
     ```sql
     SELECT user_id, SUM(points) as total_points
     FROM point_transactions
     WHERE created_at >= season.start_date AND created_at <= season.end_date
     GROUP BY user_id
     ORDER BY total_points DESC
     LIMIT 100;
     ```
2. **Redis In-Memory Caching**:
   - Hasil kalkulasi disimpan di Redis dengan key `leaderboard:<period>:<seasonId>` dan TTL **60 detik**.
   - Event invalidasi: Ketika sebuah event ditutup (`EVENT_CLOSED` dipancarkan di EventBus), cache leaderboard musim aktif otomatis di-invalidate secara asinkron.

---

## 6. User Stories

| ID | As a | I want to | So that |
| --- | --- | --- | --- |
| US-LEAD-01 | Community Member | Choose an active or archived season in Filter | I can compare results across periods |
| US-LEAD-02 | Community Member | See the first 10 participants and my own highlighted rank | I can find my rank even when I share it with someone on the board |
| US-LEAD-03 | Privacy-conscious Member | Keep sensitive PII hidden and only display my public member info (or anonymous alias if toggled) on the public board | My personal contact details stay secure and private while participating in gamification |
| US-LEAD-04 | Community Member | Share the same rank with participants on the same score | I can understand why the board assigns each rank |
| US-LEAD-05 | Community Member | View collective season target progress (e.g. 500 total attendances) with real-time percentage indicators | I feel inspired to participate together toward the shared temple community goal |
| US-LEAD-06 | Community Member | See updated standings after event closure | I can rely on automatically updated results |
| US-LEAD-07 | Community Member | Find archived standings in Filter | I can browse past seasons |

---

## 7. Acceptance Criteria

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-LEAD-01 | Filter and metrics | Karma Points and Check-ins remain visible. One Filter panel contains active periods, archives, and eligible groups. Apply submits both selections together. |
| AC-LEAD-02 | Top three podium | Each displayed rank #1–#3 has one pillar and one avatar per visible participant in the group. A truncated group shows Showing X of Y. |
| AC-LEAD-03 | Self-rank | Show YOU once inside the first 10 participants or in the personal row below them. Hide the row when the group filter excludes the viewer. |
| AC-LEAD-04 | Shared ranks | Equal scores share a rank. The next distinct score advances one rank. Order ties by username A–Z for both metrics and archived periods. |
| AC-LEAD-05 | Privacy & PII protection | Public leaderboard endpoint never returns email or class grade (nor any direct contact/birth fields, which have been removed under UU PDP data minimization). Leaderboard strictly uses usernames (@username) instead of full real names to protect privacy, and excludes permanently anonymized former accounts (`anonymizedAt != null`). |
| AC-LEAD-06 | Collective season progress | Header displays active season attendance progress bar `total_attendances / target_attendance` with percentage and days remaining. |
| AC-LEAD-07 | Cache invalidation on event close | When an event status transitions to `closed`, active leaderboard Redis/memory cache is invalidated and fresh ranks compute on next request. |
| AC-LEAD-08 | Archived seasons | Choose an archived period in Filter and apply it. The header displays Archived Season · Final Standings. |

---

## 8. Test Cases

| Test Case ID | Category | Scenario / Description | Preconditions | Test Steps | Expected Result | Type |
| --- | --- | --- | --- | --- | --- | --- |
| **TC-LEAD-01** | Filter | Change period and groups together | A custom season is active | Open Filter, choose the custom period and a group, then Apply. | One request loads the selected period and group. Closing without Apply discards the draft. | UI / Functional |
| **TC-LEAD-02** | Reset Zero | Seasonal reset verification upon new season start | Transition into new season where user has 0 attendances in range | 1. Query leaderboard for new active season.<br>2. Check user rank and points. | User displays 0 seasonal points on seasonal tab while all-time lifetime points in `UserStats` remain intact. | Positive / Functional |
| **TC-LEAD-03** | Visual Podium | Multiple avatars across three ranks | Three users share #1, two share #2, four share #3 | Open the leaderboard at 320 px. | All nine avatars appear in their rank pillars without opening a panel. | UI / Positive |
| **TC-LEAD-04** | Self Rank Placement | Viewer is participant 11 and shares rank #2 | Participant 10 and viewer have equal scores | Open the leaderboard. | The main board shows 10 participants. The personal row below shows #2 and one YOU badge. | UI / Functional |
| **TC-LEAD-05** | Tie Ranking | Equal scores across metrics | Scores are 195, 180, 180, and 150 | Load standings and inspect the avatars and rank labels. | Ranks are #1, #2, #2, #3. Both 180-score avatars appear in username order in the #2 pillar. | Positive / Algorithm |
| **TC-LEAD-06** | Privacy Protection | PII exclusion and username privacy validation | User has sensitive PII (encrypted email, full name) in DB / `UserProfile` | 1. Call `GET /api/leaderboard`.<br>2. Inspect JSON response fields for all entries.<br>3. Inspect UI rendering. | Response includes username. UI strictly renders @username rather than full real name. Endpoint never leaks email or raw ciphertext. Anonymized accounts (`anonymizedAt != null`) are excluded from active leaderboard standings. | Security / Privacy |
| **TC-LEAD-07** | Season Target | Display collective season attendance progress bar | Season has `targetAttendance: 500`, community attended 380 times | 1. Open `/leaderboard`.<br>2. Inspect season header progress bar. | Displays `"380 / 500 Attendances (76%)"` and remaining days countdown. If target reached (>= 100%), visual milestone unlocked banner is presented. | Positive / Functional |
| **TC-LEAD-08** | Cache Performance | Sub-50ms response from Redis/memory cache on repeated hits | Leaderboard computed and cached | 1. Send first request `GET /api/leaderboard`.<br>2. Send 10 concurrent requests within TTL (60s). | First request caches snapshot. Subsequent requests resolve directly from Redis/memory in $< 50\text{ ms}$ without running full table aggregations. | Performance |
| **TC-LEAD-09** | Cache Invalidation | Auto invalidation when event is finalized and closed | Active event with attendances is marked `closed` | 1. Organizer closes event (`POST /api/events/:id/close`).<br>2. EventBus emits `EVENT_CLOSED`.<br>3. Query `GET /api/leaderboard`. | Cache key `leaderboard:*` is purged. Query re-aggregates fresh points earned from closed event. | Integration / Positive |
| **TC-LEAD-10** | Empty State | Season with zero point transactions | Newly created season with no finalized events | 1. Open `/leaderboard?season_id=<empty_season>`. | HTTP 200 with empty `rankings: []`, `top_three: []`, and friendly empty state: *"No points recorded for this season yet. Attend events to make the board!"* | Edge / Negative |
| **TC-LEAD-11** | Unauthenticated Access | Unauthenticated request to leaderboard endpoint | No bearer token provided | Send `GET /api/leaderboard` without Authorization header. | HTTP 401 Unauthorized with standard error envelope. | Security |
| **TC-LEAD-12** | Max Limit Enforcement | Pagination parameter exceeding limit (`limit=500`) | Authenticated session | Send `GET /api/leaderboard?limit=500`. | Request automatically clamped to max limit (100) or rejected with HTTP 400 validation error; prevents memory exhaustion. | Security / Boundary |
| **TC-LEAD-13** | Archived Season History | View archived standings | An archived season has tied scores | Select the archive in Filter and Apply. | The header identifies the archive, and tied participants share ranks. | Positive / Functional |
