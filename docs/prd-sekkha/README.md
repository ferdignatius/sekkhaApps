# Dokumentasi Sekkha Apps

## Referensi teknis

| Referensi | Isi |
| --- | --- |
| [OpenAPI](openapi.yaml) | Kontrak REST per modul, termasuk akses, parameter, skema payload, contoh, dan respons HTTP. |
| [Konvensi API](api-contract.md) | Konvensi dan referensi historis dari kontrak Markdown. |
| [ERD database](diagrams/database-erd.html) | Tabel, kolom, dan foreign key berdasarkan [schema Prisma](../../sekkha-api/prisma/schema.prisma). |
| [Arsitektur](diagrams/architecture.html) | Hubungan web app, Express API, PostgreSQL, Redis, dan EventBus. |
| [User flow global](diagrams/user-flow.html) | Alur dari halaman publik hingga onboarding, aktivitas anggota, presensi, dan konfigurasi admin. |

Buka diagram HTML langsung di browser. Sumber Archify tersedia di folder yang sama dalam format JSON.

## PRD per domain

| Domain | Dokumen |
| --- | --- |
| Halaman publik | [Landing page](landing-page/landing-page.md) |
| Autentikasi | [Auth](general/auth/auth.md), [Onboarding](general/auth/onboarding.md), [Passkey](general/auth/passkey-biometric-auth.md) |
| Profil dan akun | [Users](general/users/users.md), [Profile & Settings](general/users/profile-and-settings.md), [Verifikasi email saat klaim akun](general/users/email-verification-for-account-claim.md) |
| Beranda | [Dashboard](home/home.md) |
| Event dan presensi | [Event](event/event.md), [Presensi](event/abensiEvent.md) |
| Gamifikasi | [Aturan poin](gamification/pointRules.md), [Musim](gamification/seasons.md), [Streak](gamification/streak.md), [Fellowship Group Pet](gamification/fellowshipGroupPet.md), [Leaderboard](leaderboard/leaderboard.md) |
| Direktori jemaat | [People Management](peoples/people-management.md) |
| Pengurus | [Analitik dan pastoral](pengurus/pengurus-analytics-and-pastoral.md) |
| Konfigurasi | [Configure](configure/configure.md), [Sekolah](configure/masterdata/schools.md), [Kategori acara](configure/masterdata/eventType.md), [Peran pelayanan](configure/masterdata/badgeActivity.md) |

Gunakan PRD untuk kebutuhan produk dan acceptance criteria. Gunakan OpenAPI untuk kontrak antarmuka. Status dan versi setiap kebutuhan tercantum di PRD terkait.
