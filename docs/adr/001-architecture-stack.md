# ADR-001: Modular Monolith & Current Production Stack

- **Status**: Accepted
- **Date**: 2026-12-02

## Context
General Project Starter v2.0 mendefinisikan default stack (Fastify + Node.js LTS + Drizzle ORM + TanStack Query + Biome) untuk project baru. Namun `sekkhaApps` sudah berjalan di production dengan arsitektur Modular Monolith berbasis Bun Workspaces (`sekkha-api` + `sekkha-frontend`).

## Decision
1. **Pertahankan stack production yang sudah terbukti berjalan** di `sekkhaApps`:
   - **Backend (`sekkha-api`)**: Express + Bun + Prisma ORM + PostgreSQL + Redis + Zod.
   - **Frontend (`sekkha-frontend`)**: React 19 + TanStack Start / Router + Vite + Tailwind v4 + `shadcn/ui` + `@/lib/api` token-scoped cache + ESLint/Prettier.
2. **Adopsi komponen standar v2.0 yang bernilai tinggi tanpa rewrite berisiko**:
   - Pengukuran Performance & Accessibility lewat **Lighthouse CI** (`sekkha-frontend/lighthouserc.json`).
   - Dokumentasi operasional terpusat di `docs/DEPLOYMENT.md`, `docs/SECURITY.md`, `docs/TESTING.md`, dan `docs/adr/`.

## Consequences
- **Positif**: Tidak ada rewrite berisiko tinggi pada 9 modul bisnis yang sudah stabil dan teruji; seluruh peningkatan kualitas (observability, security hardening, Lighthouse budget) langsung memberi dampak nyata.
- **Trade-off**: Project baru selanjutnya tetap dapat memakai starter v2.0 (Fastify + Drizzle), sementara `sekkhaApps` tetap konsisten dengan `AGENTS.md` yang berlaku.
