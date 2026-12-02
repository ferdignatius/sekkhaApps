# Testing & Performance Quality Strategy — Sekkha Apps

## 1. Test Pyramid & Commands

| Layer | Workspace | Tool | Command |
| :--- | :--- | :--- | :--- |
| **Backend Unit / Integration** | `sekkha-api` | Bun Test | `cd sekkha-api && bun test` |
| **Backend Typecheck** | `sekkha-api` | TypeScript (`tsc`) | `cd sekkha-api && bun run build` |
| **Frontend Lint & Format** | `sekkha-frontend` | ESLint / Prettier | `cd sekkha-frontend && bun run lint` |
| **Frontend Typecheck** | `sekkha-frontend` | TypeScript (`tsc --noEmit`) | `cd sekkha-frontend && bun run typecheck` |
| **Frontend Unit / Component** | `sekkha-frontend` | Vitest + Testing Library | `cd sekkha-frontend && bun run test` |
| **Performance & Accessibility** | `sekkha-frontend` | Lighthouse CI (`@lhci/cli`) | `cd sekkha-frontend && bun run build && bun run perf:lighthouse` |

> **Constraint**: Jangan jalankan `bun test` di root monorepo karena memanggil Bun test runner pada file test Vitest. Selalu jalankan test di masing-masing workspace atau via `bun --filter <workspace> test`.

## 2. Lighthouse CI Budget (`sekkha-frontend/lighthouserc.json`)
Mengaudit rute publik (`/`, `/login`) serta rute terautentikasi (`/home`, `/events`, `/leaderboard`, `/people`, `/profile`) dengan `sekkha-frontend/scripts/lighthouse-auth.cjs` (pastikan `sekkha-api` berjalan di `:4000` untuk rute terautentikasi; default akun dev `admin@sekkha.com` / `password123` atau override via `LHCI_EMAIL` & `LHCI_PASSWORD`):
- **Accessibility**: `minScore >= 0.90` (`error`)
- **Performance**: `minScore >= 0.85` (`warn`)
- **LCP**: `<= 2500ms` (`warn`)
- **CLS**: `<= 0.10` (`error`)

## 3. Definition of Done Sebelum Commit / Release
1. Backend: `bun run build` dan `bun test` lulus tanpa ada test yang di-skip atau dilemahkan.
2. Frontend: `bun run lint` → `bun run typecheck` → `bun run test` lulus.
3. Perubahan non-trivial tetap selaras dengan PRD terkait di `docs/prd-sekkha/` dan `CHANGELOG.md`.
