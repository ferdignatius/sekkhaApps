# Changelog

All notable changes to Sekkha Apps. Semver (`MAJOR.MINOR.PATCH`); newest on top. Entries are curated for humans — see git log for the full history.

## [Unreleased]

## [1.5.1] - 2026-12-03

### Added
- **Passkey WebAuthn Service (`passkeyService`)**: Added WebAuthn registration and authentication service support for passkey credentials.
- **Upcoming Events Filter (`GET /api/events?upcoming=true`)**: Added `upcoming=true` query support on `GET /api/events` (filtering `scheduled`/`active` events from current timestamp) for modular dashboard consumption.

### Changed
- **Slimmed `/api/home` & Async `HomePage` Sections**: Narrowed `GET /api/home` to `{ profile, season }` and updated `HomePage` to fetch streak (`/api/users/me/streak`), next upcoming event (`/api/events?upcoming=true&limit=1`), and recent activities (`/api/users/me/attendances?limit=5`) in parallel with per-section error & retry handling.

### Fixed
- **Atomic Last-Admin Self-Deletion Guard (`users/models.ts`, `users/services.ts`)**: Protected admin self-deletion inside a single PostgreSQL transaction with `FOR UPDATE` locking and deferred token revocation until deletion succeeds, preventing concurrent deletions from leaving zero active admins.
- **Event Detail Hydration Guard (`EventsPage.tsx`, `EventDetailSheet.tsx`)**: Disabled Edit and Duplicate actions while full `/events/:id` detail is hydrating or failed, preventing partial list data from overwriting fields on save.

### Removed
- **Unused Endpoints & Legacy Alias Cleanup**: Removed unused `GET /api/users/me/export` (deferred `US-USR-08` to V2), `GET /api/people/similar` alias (standardized on `GET /api/people/members/similar`), and in-memory `GET`/`PUT /api/configure/threshold` stub across backend, tests, OpenAPI, and PRD docs.

## [1.5.0] - 2026-12-03

### Added
- **Member Service Roles & Karma Points History on People Detail (`/people/:id`)**: Added `GET /api/people/:id/service-roles` and `GET /api/people/:id/point-transactions` (guarded by `requireAuth` + `requireRole("organizer", "admin")`), extracted shared backend query helpers (`sekkha-api/src/lib/memberActivity.ts`), moved `ServiceRolesCard` and `PointsLedger` into `sekkha-frontend/src/components/common/`, and rendered both cards in the 2-column `MemberDetailPage` grid.
- **Frontend Lighthouse CI & Architecture Documentation**: Added `perf:lighthouse` (`lighthouserc.json` + `scripts/lighthouse-auth.cjs`), OpenAPI spec (`docs/prd-sekkha/openapi.yaml`), `docs/DEPLOYMENT.md`, `docs/SECURITY.md`, `docs/TESTING.md`, ADR-001, and interactive architecture/ERD/user-flow diagrams.

### Changed
- **Module Navigation & CSS Code-Splitting**: Extracted `ModuleDefinition` metadata into `modules/*/navigation.ts` for cleaner tree-shaking in `shell/registry.ts`, moved authenticated-only print/QR styles into `authenticated.css`, and added font/hero image preloading on `/` and `/login`.

### Fixed
- **Passkey Post-Login Enrollment Retries (`passkeyService`, `passkeyStore`)**: Kept the 120s post-login enrollment grant readable across retries until registration verification succeeds, logged WebAuthn verification failure reasons on the server, and removed `sendPasskeyAddedEmail`.
- **Lighthouse Accessibility & CLS Fixes (`__root.tsx`, `HomePage`, `LeaderboardPage`, `ProfilePage`, `MemberDetailPage`, `ServiceRolesCard`)**: Removed `maximum-scale=1` from viewport meta, stabilized `/home` hero height to eliminate CLS, replaced Radix `TabsTrigger` dangling `aria-controls` on `/leaderboard`, added `role="img"` to claim badges, and fixed heading order on `/profile`.

## [1.4.4] - 2026-11-30

### Fixed
- **Root `AuthProvider` Wrapping & HMR Context Stability (`__root.tsx`, `AuthContext.tsx`)**: Moved `<AuthProvider>` into `RootDocument` (`shellComponent`) so error/not-found boundaries and all routes remain wrapped, and preserved `AuthContext` identity across Vite HMR reloads.

## [1.4.3] - 2026-11-30

### Changed
- **Grouped Tied Ranks & Clean Rank Numbers (`LeaderboardList`, `LeaderboardPodium`)**: Grouped tied ranks (`#4`–`#10`) into a single expandable row with `AvatarGroup` + `AvatarGroupCount` (`+N`), and removed the `#` prefix from leaderboard rank numbers.

### Fixed
- **Sign-Out / Sign-In & Leaderboard Auth Races (`authService`, `AuthContext`, `LoginPage`, `LeaderboardPage`)**: Awaited `POST /api/auth/logout` (`keepalive: true`, 800ms cap) before redirecting on logout, suppressed opportunistic Passkey autofill errors and cancelled pending ceremonies before manual Passkey sign-in, and guarded `GET /api/leaderboard` behind `authState.status === "authenticated"` while ignoring `AbortError`.

## [1.4.2] - 2026-11-30

### Changed
- **iOS-Style Month Swipe Calendar (`EventCalendar`)**: Added a 3-panel horizontal swipe pager (`Prev | Current | Next`) with `overflow-hidden` clipping, live drag peeking, smooth slide transitions (`prefers-reduced-motion` aware), and desktop-only (`sm:flex`) prev/next month buttons.
- **Leaderboard Top 10 Ranks & Podium `AvatarGroup` (`LeaderboardPage`, `LeaderboardPodium`)**: Raised fetch limit to `50` and capped display at `MAX_DISPLAY_RANK = 10` so Rank `#4`–`#10` stay visible even with large ties on the podium, and grouped tied podium avatars into `AvatarGroup` (max 3 avatars prioritizing `YOU`) + `AvatarGroupCount` (`+N`).

## [1.4.1] - 2026-11-30

### Fixed
- **Reverse Proxy `TRUST_PROXY` & Rate-Limit Validation (`app.ts`, `.env.example`)**: Added `parseTrustProxy` to parse numeric proxy hop counts (e.g. `TRUST_PROXY=2` for Cloudflare → Nginx → container API) and booleans properly for Express, disabled false-positive `forwardedHeader` validation in `express-rate-limit`, and documented `TRUST_PROXY=2` in `.env.example`.

## [1.4.0] - 2026-11-30

### Added
- **WebAuthn / Passkey Biometric Authentication**: Added Face ID / Touch ID / Fingerprint sign-in and enrollment (`PasskeyCredential` Prisma migration, Redis single-use challenge store, `@simplewebauthn/server` & `@simplewebauthn/browser`, `LoginPage` Passkey button + conditional autofill, post-login enrollment prompt, `ProfileSettingsView` device management, and PRD `passkey-biometric-auth.md`).
- **Badge-First Service Role Assignment Sheet (`ServiceRoleAssignmentSheet`)**: Added responsive Drawer/Dialog sheet allowing organizers and admins to assign multiple attendees per service role badge while enforcing 1 role per attendee per event, plus nested `z-[120]` stacking and post-close service role corrections (`corrected_attendance_id`).
- **PWA App Identity & Link Handling (`manifest.json`, `__root.tsx`)**: Updated default PWA name to `Sekkha Apps` and added `launch_handler` (`navigate-existing`) + `handle_links: "preferred"`.

### Changed
- **Service Roles Radar Chart (`ServiceRolesCard` & `getServiceRoles`)**: Included all active `BadgeActivity` types (`count: 0` if unused) so the 2-series Radar Chart (`This Year` in Clay Ochre vs `This Semester` in Clay Teal) renders by default, normalized to `0–100%` scale with raw `N×` counts shown in tooltips and legend-only layout.
- **Leaderboard Page & Filter Drawer (`LeaderboardPage`, `LeaderboardHeader`, `CommunityGoalWidget`)**: Moved `Filter` trigger to `PageBreadcrumb` `actions`, replaced mobile `Dialog` with responsive `Drawer` (including drag handle in `DrawerContent`), single-row `Groups` toggle pills, collapsible `Archived periods`, sleek Hero Card with integrated mobile `Community goal` progress strip, and excluded zero-point/zero-checkin users from the podium (`No rank`).
- **Docker & DB/Redis Resource Tuning (`docker-compose.yml`, `docker-compose.prod.yml`)**: Added PostgreSQL memory tuning, Redis `maxmemory 256mb` (`volatile-lru`), container resource limits (`768M` for `sekkha-api`), and log rotation.

## [1.3.3] - 2026-11-27

### Added
- **Schools & Event Management Modules**: Added school request onboarding/profile search flow, pending school request badges across tabs/sidebar/quick-access, and Events/People/Configure module pages and UI components.

### Changed
- **Configure Master Data UI (`EventTypeListPage`, `EventTypeDetailPage`, `SchoolPage`, `SchoolDetailPage`)**: Aligned `EventTypeListPage` with `SchoolPage` (full-width responsive container, 2x2/4-col stats grid, `rounded-full` search with `startIcon` and filter chips, clickable cards, and mobile FAB). Updated `EventTypeDetailPage` and `SchoolDetailPage` to default to read-only mode with a 3-dot action menu (Edit / Delete).
- **Navigation Back Behavior**: Standardized `PageBreadcrumb` back targets (`backTo="/home"` on top-level master data menus, back-to-directory/list on detail pages).

## [1.3.2] - 2026-11-25

### Added
- **Fellowship Group & Shared Virtual Pet PRD (`prd-sekkha/gamification/fellowshipGroupPet.md`)**: Drafted MVP specification for Activist+-led fellowship groups (max 5 members/group), referral auto-join integration, shared group pet mood/lifecycle, and Home widget + detail drawer UI.

### Changed
- **Core Web Vitals & Asset Delivery (`HeroSection`, `DashboardMockup`, `LandingPage`, `styles.css`)**: Downscaled and compressed background WebP assets (~139 KB saved), removed unused `@fontsource-variable/geist` import, preloaded the Hero background image with `fetchPriority="high"`, removed above-the-fold entrance opacity delays, added explicit image dimensions, and applied `content-visibility: auto` to below-the-fold Landing Page sections.
- **Background Asset Reorganization (`/background/*`)**: Updated references for `/background/home-background.webp` and `/background/profile-backgorund.webp` across `HomePage`, `ProfilePage`, `MemberDetailPage`, `HeroSection`, and `DashboardMockup`.
- **Landing Page Primary CTA (`HeroSection`, `CTABanner`, `LandingNavbar`)**: Updated `Join for Free` CTAs to `Sign In` (`/login`) and removed the duplicate mobile drawer CTA button.

## [1.3.1] - 2026-11-25

### Added
- **Real-Time QR Check-In `SuccessLottie` Notification (`attendanceStream.ts`, `useAttendanceCheckInListener`, `QrCheckInSuccessOverlay`)**: Added SSE attendance stream (`GET /api/events/attendance/stream`) with 3s short-polling fallback (`GET /api/events/attendance/latest`) so members viewing their QR code immediately see the `SuccessLottie` animation, event title, `On Time`/`Late` badge, and `+N pts` pill when scanned by an organizer.
- **Reusable `SuccessLottie` Component (`/assets/success.json`)**: Added `SuccessLottie` & `SuccessLottieModal` across `ForgotPasswordPage`, `OnboardingPage`, `AttendanceScanPage`, and QR check-in overlays.
- **Responsive Breakpoint Hook & Monorepo Guidelines (`useIsDesktop.ts`, `AGENTS.md`)**: Added shared `useIsDesktop` hook and documented monorepo engineering standards in `AGENTS.md`.

### Changed
- **Responsive QR Drawers (`MemberQrModal`, `ProfilePage`)**: Replaced forced `88dvh`/`96dvh` expandable drawers with fit-content bottom `Drawer` on mobile (`< 640px`) and centered `Dialog` on desktop (`sm:max-w-md` for Home/Events QR, `sm:max-w-lg` for Profile Digital Member Pass).
- **Streak & Profile Skeleton Refinements (`StreakFlame`, `ProfilePage`)**: Refined streak tier styling and profile loading skeleton layout.

## [1.3.0] - 2026-11-24

### Added
- **4-Tier Animated Streak Flame (`StreakFlame` & `/streak-pack/*.json`)**: Added reusable Lottie streak flame on `HomePage` with 4 unified-size color-coded tiers (`Dead Fire` static stone-gray for `0`/`paused`/`inactive`/`expired`, `Small Fire` warm amber-gold for `1`, `Medium Fire` classic orange-red for `2`, and `Big Fire` Sekkha crimson-magenta for `3+`), looping for 1 minute on load with tap-to-replay and `prefers-reduced-motion` support.
- **Profile-Style Member Detail (`MemberDetailPage` & `activityHeatmap.ts`)**: Redesigned `MemberDetailPage` to mirror `ProfilePage` with Warm Sunrise + `/Serene Sky Garden Pavilion.webp` backdrop, curved warm sheet, avatar claimed/unclaimed corner badge, 52-week `WeeklyActivityHeatmap` contribution graph (backed by shared `buildYearlyWeeklyHeatmap` helper and `getMemberDetail` streak/heatmap payload), expandable `DigitalMemberCard` bottom drawer, and 3-dot Administrative Actions FAB drawer.
- **Profile Settings & Tabless Contribution View (`ProfilePage`, `ProfileSettingsView`, `WeeklyActivityHeatmap`)**: Added dedicated Settings sub-view, `DeleteAccountDialog`, full-width expandable Digital Member Pass drawer with inline QR enlarge, and 52-week contribution grid with date-range popovers.

### Changed
- **Unified Karma Points Iconography (`Bolt`)**: Standardized Karma Points, `Pts`, Bonus Points, and Point Rules icons across `HomePage`, `ProfilePage`, `PointsLedger`, `DigitalMemberCard`, `MemberDetailPage`, `MemberAttendanceTab`, `EventDetailSheet`, `Leaderboard`, `LandingPage`, and `Configure` modules to `<Bolt />`.
- **Member Attendance Layout & Light-Only Theme (`MemberAttendanceTab`, `__root.tsx`, `styles.css`)**: Streamlined `MemberAttendanceTab` to a proportional single-row card layout, locked `color-scheme: light only`, and adopted `.webp` hero artwork for Home and Profile.

### Fixed
- **Lottie Loop-Boundary Flicker (`streak-pack/*.json`)**: Aligned `layers[0].op` with `root.op` across active Lottie files to eliminate the 1-frame blank flash at loop boundaries, and froze all keyframes in `streak-dead.json` (`op: 1`) so Dead Fire stays completely static.

## [1.2.4] - 2026-11-22

### Added
- **Configurable `COOKIE_DOMAIN` Support (`controllers.ts` & `.env.example`)**: Added optional `COOKIE_DOMAIN` environment variable support in `getRefreshCookieOptions()` so first-party subdomain deployments (`app.domain.com` + `api.domain.com`) share `SameSite=Lax` refresh cookies consistently across `Set-Cookie` and `clearRefreshCookie`.
- **Redis AOF Persistence (`docker-compose.yml`)**: Enabled `--appendonly yes` on the `redis` service so active refresh tokens and revocation records survive container restarts.

## [1.2.3] - 2026-11-21

### Added
- **Unified Cross-Tab Refresh Coordinator (`authRefresh.ts`)**: Added `coordinatedRefreshSession` using Web Locks API with a `localStorage` lease mutex fallback, `observedToken` vs `latestToken` comparison, `BroadcastChannel`/`storage` cross-tab sync, bounded retry on `409 REFRESH_CONCURRENT`, and `Retry-After` cooldown handling on `429`.
- **Client-Side JWT Expiry Pre-Check (`jwt.ts`)**: Added `isJwtExpired` to skip redundant `401 GET /api/auth/verify` calls in `AuthContext` and proactively refresh expired JWTs before `apiFetch` calls.
- **Refresh Token Family Tracking & Reuse Detection (`refreshTokenStore.ts`)**: Added `familyId` tracking, distributed per-token atomic Redis locks, hash-tagged keys (`{auth:refresh:...}`) for Redis Cluster slot compatibility, and `revokeTokenFamily` so confirmed reuse revokes only the compromised session lineage while preserving other healthy devices.
- **CSRF Protection & Isolated Refresh Limiter (`app.ts`)**: Added `validateCookieCsrfMiddleware` on `/api/auth/refresh` and `/api/auth/logout`, plus dedicated `refreshLimiter` (`60 req / 15m`) isolated from `/login` and `/register`.
- **Security & Auth Integration Tests**: Added comprehensive test suites in `authSecurityRemediation.test.ts`, `authRefresh.test.ts`, `AuthContext.test.tsx`, `api.test.ts`, and `routeGuard.test.ts`.

### Changed
- **Recoverable Token Rotation & Logout Reliability (`services.ts`, `controllers.ts`, `redis.ts`, `tokenRevocation.ts`)**: Persisted new refresh tokens before consuming old ones (preserving sessions on transient DB/Redis failures), returned `409 REFRESH_CONCURRENT` without clearing the browser cookie on lock contention, centralized `isRedisReady()` / `canUseRedisStore()`, propagated production Redis outages (`503`), and ensured `handleLogout` always clears the refresh cookie.
- **Zombie Session & Deep-Link Redirect Preservation (`AuthContext.tsx`, `LoginPage.tsx`, `useLoginForm.ts`, `routeGuards.ts`)**: Prevented SSR false redirects on `_authenticated` routes, preserved `?redirectTo=` query parameters (e.g. `/events?eventId=...`) across `/login` via `navigateToSafeRedirect`, added `validateSearch` on `/events`, and synced `AuthContext` immediately on `sekkha:session-invalidated` and cross-tab logouts.

## [1.2.2] - 2026-11-21

### Added
- **Global Toast Notification (`Toast` & `sonner`)**: Added `Toast` wrapper in `components/base/Toast.tsx` backed by `sonner` (`components/ui/sonner.tsx`) and replaced inline banner/toast states across `EventsPage`, `Configure`, and `ProfilePage`.
- **Collapsible Bottom Sheet (`CollapsibleBottomSheet` & `Drawer`)**: Added `Drawer` base primitive and `CollapsibleBottomSheet` for mobile event list drag/scroll-to-expand over the calendar.
- **Home Hero Illustration (`/home-background.svg`)**: Added vector sunrise/vihara hero wallpaper with soft cream readability scrim and transparent `PageBreadcrumb` top bar on `HomePage`.
- **Event Deep-Link Skeleton & Fallback (`PageSkeletons` & `EventsPage`)**: Added `EventDetailSkeleton` / `EventDetailSkeletonBody` for instant deep-link loading on `/events?eventId=...` and an `"Event not found"` fallback state with `"Back to Events"`.

### Changed
- **Home & Navigation UI**: Streamlined `HomePage` hero to greeting, date, Streak, Karma Points text, and top-bar Attendance QR action; standardized `"Karma Points"` terminology across UI modules.
- **Skeleton Loading Alignment (`PageSkeletons` & `_authenticated.tsx`)**: Synchronized `HomeSkeleton`, `EventsSkeleton`, `LeaderboardSkeleton`, `ProfileSkeleton`, `PeopleSkeleton`, `ConfigureSkeleton`, `GenericSkeleton`, and `AuthenticatedSkeleton` with the latest `PageBreadcrumb` and responsive layouts, and added inline loading skeletons for `HomePage` highlight cards.
- **Debounced Search & Numeric Input (`useDebounce` & `numericInput`)**: Standardized search debounce to `1000ms` with Enter-key flush support (`EventsPage`, `PeoplePage`) and added `numericInput.ts` helper for `EventForm` and `Configure` numeric fields.
- **Auth & PWA Cache Resilience**: Hardened refresh-token rotation and auth state verification (`AuthContext`, `authService`, `refreshTokenStore`) and updated `sw.js` caching strategy.

### Fixed
- **First-Paint Black Screen & `?eventId=` Waterfall**: Set explicit light-mode warm cream `#fffaf0` background on `<html>` and `<body>` in `__root.tsx`, moved `syncFromUrl` out of `setSelected` updater in `EventsPage.tsx`, parallelized `GET /events/:id` and `GET /events/:id/attendances` via `Promise.all`, and deferred monthly calendar/category fetches until returning from detail view.

## [1.2.1] - 2026-11-20

### Added
- **Weekly Activity Heatmap (`ProfilePage` & `sekkha-api`)**: Added `GET /api/users/me/activity-heatmap` endpoint and `WeeklyActivityHeatmap` component (`1 box = 1 week` event check-ins with Clay Teal intensity scale), defaulting to a full-width strip for the active month and expanding into a compact borderless 2-column inline matrix for the full year.
- **Admin Reset Closed Event to Draft (`sekkha-api` & `EventDetailSheet`)**: Added admin-only `Reset to Draft` action for closed events, reverting finalized event points and returning the event to `scheduled` status while preserving attendance drafts.
- **Past Seasons Responsive Browser (`LeaderboardHeader`)**: Moved `Past Seasons` trigger to the top-right header action bar and upgraded the selector to a `ResponsiveFormModal` (Bottom Sheet on mobile, Dialog on desktop) with search, UTC-safe year filter pills, and a `Back to Current Season` shortcut.

### Changed
- **Event Form & Date-Time Picker UX**:
  - Replaced `Location` recommendation chips with an on-focus recent-locations dropdown (up to 3 last used venues; hidden when history is empty so typed text acts directly as a new location).
  - Decoupled `Category` selection from `Event name` so choosing a category sets late-penalty defaults without overwriting the event title.
  - Refined `DateTimePicker` with a mobile `Date | Time` segmented toggle, automatic advance to `Time` after date selection, single `Today` button (`hideTodayButton`), and Sekkha `Select` controls for custom hour/minute.
  - Updated `buildDefaultEventDescription` greeting (`"Hallo Sobat Teenagers! 👋"`), universal clock emoji (`⏰`), and QR Pass check-in reminder.
- **Responsive UI/UX Refinements (`Home`, `Events`, `Leaderboard`, `Profile`)**:
  - Aligned desktop (`lg+`) 2-column layout in `EventsPage` (scoping search & create toolbar to the left event list column and adding a month/selected-date header to the right calendar card) and placed `EventCard` status badges inline with the title.
  - Dynamic calendar dot filtering in `EventsPage` when filtering by category or search query.
  - Streamlined mobile layouts, touch targets, and progressive disclosure across `HomePage`, `ProfilePage`, `LeaderboardPage`, `EventDetailSheet`, and `AttendanceListSheet`.

## [1.2.0] - 2026-11-14

### Added
- Replaced legacy `DateTimePickerPopover` with unified `DateTimePicker` in `components/common/` aligned with `DESIGN.md` tokens, preset chips, and non-modal inline drawer workflow.
- Containerized deployment ready multi-stage `Dockerfile` and release tooling for `sekkha-api`.
- Event attendance management system with organizer QR scanning, unified attendee lookup, and draft status lifecycle.
- Email delivery safeguards with automatic retry limits, timeout protection, and PII masking.

### Changed
- Refactored `EventForm` and `ResponsiveFormModal` to integrate with the refined date-time picker and form components.
- Updated package configs and version alignments across monorepo workspaces.


## [1.1.0] - 2026-11-08

### Added
- Extracted shared high-contrast `MemberQrModal` component in `components/common/` with unit test suite (`MemberQrModal.test.tsx`), unifying digital check-in QR passes across `home` and `users` (`DigitalMemberCard`).
- Comprehensive unit test suite for configure backend schemas, validation constraints, and business guardrails (`sekkha-api/src/modules/configure/__tests__/configure.test.ts`).
- Unit test suite for configure frontend navigation module definition English UI compliance (`sekkha-frontend/src/modules/configure/internal/__tests__/ConfigureEnglishUI.test.tsx`).
- Isolated unit test suite covering PRD test cases TC-AUTH-01 through TC-AUTH-13 in `sekkha-api/src/modules/auth/__tests__/auth.test.ts`.
- Unit test suite for events access control and visibility matrix (`sekkha-api/src/modules/events/__tests__/policy.test.ts`).
- English UI consistency rule in `AGENTS.md` requiring all user-facing strings across `sekkha-frontend` to be in English.
- Comprehensive bilingual (Bahasa Indonesia & English) Privacy Policy compliant with Indonesian Law No. 27 of 2022 on Personal Data Protection (UU PDP) and tailored for Vihara Tri Maha Dharma Buddhist youth community (`privacyContent.ts`).
- Dedicated public `/privacy` page route with quick table of contents, print layout, and bilingual language switch.
- Unit tests for `PrivacyPolicyDocument` and `PrivacyPolicyPage`.

### Changed
- Responsive layout and Clay design token refinements in `HomePage.tsx` and `DhammaWidget.tsx` (standardizing primary ink to `#0a0a0a`, adaptive Quick Access grid, responsive mobile touch targets).
- Leaderboard season resolution: gracefully deactivates expired custom seasons and automatically falls back to current active semester (`Semester 2 · 2026`) and annual periods, preventing 0-point displays for post-season events.
- Added real-time leaderboard cache invalidation (`leaderboard:*`) whenever an event is closed and points are finalized in `sekkha-api/src/modules/events`.
- Added active date bounds check (`endDate >= now`) when assigning active season to new events.
- Proportioned Event Overview and resolved action button stacking: balanced key metrics into 3 equal bento cards (`sm:grid-cols-3`), harmonized 2-column content grid with event rules table and attendance snapshot, and wrapped management actions (`Edit`, `Duplicate`, `Delete`) into responsive segmented capsule to prevent overlapping on mobile and tablet.
- Standardized `AttendanceListSheet` and `EventDetailSheet` UI color tokens to strictly follow `DESIGN.md` (warm cream surfaces `#fffaf0`/`#faf5e8`, `#e5e5e5` borders, `#0a0a0a` ink, replacing ad-hoc tinting).
- Aligned frontend events attendance access with PRD AC-EVT-01: restricted `/events/scan` UI and attendance tab strictly to `organizer` and `admin`, displaying member attendance profile card guidance for `member` and `activist`.
- Refactored English UI copy across master data category descriptions and event detail timestamps in `sekkha-frontend/src/modules/events`.
- Standardized registration conflict response to HTTP 409 (`"Email already registered"`) per PRD TC-AUTH-02; updated frontend auth service, form hooks, and UI error states accordingly.
- Event Attendance and Lifecycle PRD Alignment:
  - Removed deprecated real-time SSE stream (`/api/events/:id/live-attendance`) per PRD draft attendance architecture.
  - Aligned activist visibility condition in `services.ts` and `canViewEvent` in `policy.ts` with PRD visibility specifications.
  - Standardized past event activation error message to English (`"Event cannot be activated because its scheduled date has already passed"`).
  - Parallelized batch stats upsert in attendance finalization via `Promise.all` for performance.
  - Replaced Indonesian delete confirmation dialog copy in `EventsPage.tsx` with English.
- Upgraded `PrivacyPolicyModal` in registration flow to support bilingual toggling between full Indonesian PDP-compliant legal terms and English summary with scroll-to-bottom agreement verification.

### Fixed
- Replaced residual pure white (`bg-white`) backgrounds and focus/hover states in `AttendanceListSheet` and `EventDetailSheet` with designated Clay warm surfaces (`#fffaf0`, `#faf5e8`, `#ebe6d6`) per `DESIGN.md`.
- Standardized school request creation response message in `sekkha-api/src/modules/schools/controllers.ts` to English (`"School request submitted successfully and pending approval"`).
- Standardized configure mutation authorization check in `sekkha-api/src/modules/configure/routes.ts` to route errors through `AppError(..., 403, "FORBIDDEN")`.
- Authentication PRD alignment and mockability:
  - Enabled dynamic dispatch on `authModels` named exports in `sekkha-api/src/modules/auth/models.ts` for unit test isolation.
  - Enhanced API `errorHandler.ts` to respect custom `status` properties on thrown errors.
- Hardened authentication flow and modular boundaries across API and Frontend:
  - **Sign-Up Validation**: Added mandatory `name` field validation on both frontend forms and backend OTP registration schema (`RequestRegisterOtpSchema`).
  - **Onboarding Route Guard**: Added redirect checks in `_authenticated.tsx` preventing users with `onboardingCompleted: false` from accessing app pages before completing onboarding.
  - **Forgot Password Enumeration Leak**: Fixed error response handling in `ForgotPasswordPage.tsx` to return a uniform generic safe message, preventing email enumeration.
  - **Rate Limiter Envelopes**: Standardized rate limiter error responses in `src/app.ts` to follow the standard `apiFailure` envelope (`{ status: "fail", code: 429, ... }`).
  - **Logout Stale Token Resiliency**: Removed blocking `requireAuth` on `POST /api/auth/logout`, allowing clients with expired access tokens to cleanly invalidate refresh tokens and clear cookies.
  - **Clean Architecture Boundaries**: Extracted cross-module email notifications to shared infrastructure (`src/lib/email.ts`), removed private internal imports from `users/services.ts`, deleted redundant `auth/internal/utils.ts`, and eliminated dead `prisma.refreshToken` calls in `refreshTokenStore.ts`.
  - **Startup Performance Optimization**: Updated frontend `authService.verifyToken` to populate `AuthContext` directly from `/api/auth/verify` response payload, eliminating redundant `GET /api/users/me` round-trips.
  - **Username Collision Optimization**: Optimized `generateUniqueUsername` from $O(N)$ sequential database round-trips to a single indexed `startsWith` query with in-memory set lookups.
- Resolved CORS preflight blockage for Vercel origins (e.g., `https://sekkha-puggala.vercel.app`):
  - Moved CORS middleware to the top before rate limiters and route handlers in `sekkha-api/src/app.ts`.
  - Implemented regex wildcard resolution supporting patterns like `https://*.vercel.app` in `isOriginAllowed`.
  - Ensured rate limiters skip `OPTIONS` preflight requests (`skipPreflight`).
  - Added unit test suite `cors.test.ts` verifying origin normalization and wildcard resolution.

### Security
- Restricted People module access strictly to `organizer` (pengurus) and `admin`:
  - **Backend**: Restricted `GET /api/people` (list) and `GET /api/people/:id` (detail) to `requireRole("organizer", "admin")`, disallowing unauthorized queries from `member` and `activist`.
  - **Frontend Navigation**: Moved `/people` from general navigation items to `pengurusNavItems` so it is hidden from desktop sidebar and mobile bottom dock for non-organizer/admin users.
  - **Frontend Route Guards**: Added `beforeLoad` route guards on `/people` and `/people/$memberId` redirecting non-pengurus to `/home`.
  - **Defense-in-depth**: Added client-side redirect effects in `PeoplePage` and `MemberDetailPage` components and filtered quick-access tiles on `HomePage`.

## [1.0.0] - 2026-10-19

### Added
- Browser native EventSource (SSE) authentication support via `?token=` query parameter fallback on `requireAuth` middleware (`sekkha-api/src/middleware/auth.ts`).
- Real-time live attendance feed on the organizer scanner page via SSE stream (`/api/events/:id/live-attendance`), automatically updating recent check-in queue, counts, and cache.
- Dedicated Member QR Code card for members (`umat`) on the attendance scan page, allowing attendees to present their unique registered QR to organizers at check-in stations.
- Strict Content-Security-Policy (CSP), `X-Frame-Options: DENY`, `Cross-Origin-Embedder-Policy: credentialless`, and Camera `Permissions-Policy` headers on the frontend root layout.
- Runtime Zod response validation on `/events` and `/users/me` API queries to guarantee type and data contract safety.

### Changed
- Harmonized attendance flow with vihara domain model: members no longer self-scan event codes, avoiding 403 authorization errors and enforcing organizer-mediated check-in.
- Cleaned up all ESLint warnings (`@typescript-eslint/require-await`, `no-shadow`) and unused variables across frontend test files and components.
- Applied Prettier code formatting consistently across all frontend modules.

## [1.4.0] - 2026-09-15

### Added
- Single-use Refresh Token lifecycle with automatic rotation and revocation via `POST /api/auth/refresh` and HttpOnly cookies (`sekkha_refresh_token`).
- Server-Sent Events (SSE) real-time streaming endpoint (`GET /api/events/:id/live`) for instant attendee check-in broadcasting on the scanner dashboard.
- Comprehensive Read-Only Security Audit Report (`AUDIT_REPORT.md`) reviewing OWASP Top 10 2021, concurrency, architecture, and performance.
- Formal API Contract Specification (`docs/sekkha-api-contract.md`) as single source of truth for request/response payloads, status codes, and envelopes.
- Structured Security Audit Logger (`src/lib/auditLogger.ts`) for tracking authentication lifecycle, permission elevation, and sensitive administrative operations.
- Client-side secure token storage abstraction (`src/lib/storage.ts`) and silent token refresh in `@/lib/api`.
- ESLint 9 configuration with strict quality gate rules for `sekkha-frontend`.
- Unit tests for token revocation, refresh rotation, EventCard rendering, and attendance scan flows.

### Changed
- JWT verification hardened: pinned algorithm to HS256, enforced issuer/audience validation, and verified secret presence & strength during boot.
- Token revocation blacklist hashes bearer tokens with SHA-256 before storage in memory/Redis instead of storing raw credentials.
- Attendance scanning and roster access (`GET /events/:id/attendances`) strictly restricted to `pengurus` and `admin` roles, preventing unauthorized member access and self-check-in abuse.
- Bounded queries across events, notifications, teams, and users with enforced limits (`take`/pagination) to eliminate full-table scan and memory exhaustion risks.
- User and profile responses sanitized across all endpoints to omit password hashes, PIN hashes, and internal authorization timestamps.
- Rate limiting backed by Redis store (`rate-limit-redis`) when available with strict proxy hop parsing.
- Overrode `qs` dependency to `>=6.16.0` to eliminate prototype vulnerability advisory.

## [1.3.0] - 2026-09-10

### Added
- `POST /auth/logout` with token revocation (Redis blacklist + in-memory fallback); frontend logout now calls it before clearing the stored token.
- Dedicated OTP rate limiter (5 requests/15 min/IP) on all register and forgot-password OTP endpoints, plus a brute-force guard: OTP is voided after 5 wrong attempts.
- OTP codes are now generated with a CSPRNG (`crypto.randomInt`) instead of `Math.random`.
- GDPR / UU PDP user data export (`GET /users/me/export`) and self-serve account deletion (`POST /users/me/delete-account`).
- Concurrency-safe unique user number generation (`src/lib/userNumber.ts`) with sequence-order lookup and conflict retry loops.
- Field-level encryption at rest (AES-256-GCM) for member PII — email, phone, class grade, birth date, gender — with HMAC-SHA256 blind-index email lookup; keys configured via `ENCRYPTION_KEY`/`BLIND_INDEX_KEY`.
- Claim PIN flow for pre-provisioned members: pengurus/admin generate a bcrypt-hashed 30-day PIN (`POST /teams/members/:id/generate-claim-pin`), and the member claims their account via `POST /teams/link-legacy-account`, merging attendance and points history.
- Tier 1 one-way hashing for `claimPin`: claim PINs are now hashed with bcrypt (12 rounds) in the database, never returned via API responses, and securely compared during account linking.
- Tier 2 AES-256-GCM at-rest encryption for sensitive PII (`User.email`, `UserProfile.phone`, `UserProfile.birthDate`, `UserProfile.gender`, `UserProfile.classGrade`) using 12-byte random IVs and authenticated tag verification (`src/lib/crypto.ts`).
- Deterministic HMAC-SHA256 blind indexing (`User.emailBindex`) enabling $O(1)$ unique constraint enforcement and fast lookup without storing plaintext emails in the database.

### Changed
- `requireAuth` rejects revoked tokens, re-reads the user role from the DB, and invalidates sessions issued before a password change/reset.
- JWT: `JWT_SECRET` is required (no fallback secret), default expiry 1 day, and `.env.example` sample lowered to 14 days.
- OTP dev console logging is disabled when SMTP is configured or in production; email recipients and PII are masked in logs.
- Password minimum length raised to 8 characters with bcrypt 12 rounds.
- Anti-enumeration: `POST /forgot-password/request` and `POST /register-otp/request` return uniform generic success responses.
- HTML injection prevention: all email recipient names and variables are escaped, and OTP removed from subject lines.
- Attendance can only be recorded while an event status is `active`; QR scans must match the event's QR code, and QR codes are exposed only to pengurus/admin. Draft/cancelled events are hidden from non-privileged members.
- Member password resets now email the temporary password when an email exists; offline members get it displayed once with a change-on-login flag. Default member passwords use high-entropy CSPRNG values.
- Reverse proxy trust (`trust proxy: 1`) and strict exact-match CORS origins configured (no wildcards).
- Production Docker container runs as non-root user (`USER bun`); database seeding is blocked when `NODE_ENV=production`.
- Stricter ISO datetime parsing on `birth_date`, `event_date`, `start_date`, and `end_date` to prevent 500 runtime errors on invalid dates.
- Strict schema validation (`.strict()`) on `PUT /api/configure/threshold`.
- `GET /api/leaderboard?refresh=true` forced recalculation restricted to `pengurus` and `admin`.

### Removed
- Google OAuth remnants (`oauth.ts` and mock routes) and the default-password fallback when resending a registration OTP.
- User custom avatar image upload / update (`avatar_url`), replaced by deterministic stylized initials display.
- Role invitation flow end to end: `RoleInvitation` model and `/teams/invitations` endpoints, frontend invitation accept/reject actions, and the `role_invitation` notification type.
- Role invitation email system and `RoleInvitation` database model; role assignment is now managed directly by administrators via People / Community member management.

### Changed
- User table normalized: personal data and stats moved into 1:1 `UserProfile` and `UserStats` tables; new master tables `EventType`, `Season`, and `Level` wired into events, auth, schools, leaderboard, and users modules.
- `GET /users/me` now resolves school via relation and returns `school_id`; seed data updated for the new schema.
- Events module no longer auto-registers new users into the welcome event on `user.registered`; the subscriber only logs the welcome flow for now.

## [1.2.0] - 2026-09-08

### Added
- Events page: month/year picker, category dropdown, date search, attendance list per event, and role-guarded create/duplicate/delete actions.
- Leaderboard page: selectable scoring metrics, podium layout, role-filtered entries, and pagination.
- Teams page: search plus role-based category filtering and pagination.
- Two new shadcn-style UI components: `field` (`Field`/`FieldLabel`) and `pagination`.
- `EventCalendar` gains a `hideHeader` prop for compact form pickers.
- `MobileDock` tests and a `matchMedia` mock in `test-setup` (needed by the `use-mobile` hook).

### Changed
- Mobile nudge dock is now role-aware: Community is hidden for `umat`, and nav order matches the sidebar (Home, Events, Leaderboard, Community, Profile).
- `app-sidebar-profile-sync` test rewritten to use `SidebarProvider`/`TooltipProvider` and a router mock instead of `MemoryRouter`.
- Landing page responsive overhaul per `DESIGN.md`: mobile-first section padding, typography scale fixed at breakpoints (no more 72px hero overflow), StatsSection dividers corrected on 2-column mobile grid, sticky notes shrink on small screens.
- Removed codewhale runtime state and unused scratch files; added `AGENTS.md` with repo conventions.

### Fixed
- Landing page hero/feature/event/leaderboard headlines no longer win over mobile size utilities (custom `text-display-*` utility conflicts).
- Dashboard mockup used undefined color tokens (`sekkha-yellow-dark`, `sekkha-brand-yellow-deep`, `bg-sekkha-surface-yellow`, `fill-orange-55`); mapped to valid Clay tokens.
- Weekly quests in the dashboard mockup are now real `<button>`s with `aria-pressed` (were non-focusable `div`s).
- Mobile nav drawer now traps Tab focus and scrolls when taller than the viewport.

## [1.1.0] - 2026-09-06

### Added
- Full-stack modular core: auth, users, events, leaderboard, configure, teams, notifications, pengurus, schools modules.
- Public landing page for Vihara Tri Maha Dharma Buddhist youth community (hero, features, stats, events, leaderboard, CTA, footer).
- Insight & analytics dashboard page for pengurus/admin.
- Testing infrastructure: vitest + jsdom unit tests and fast-check property-based tests.
- Configurable JWT expiry (`JWT_EXPIRES_IN`).

### Changed
- Backend runtime migrated to a full Bun stack (dev tooling + Alpine Docker image).
- Docker compose pins the published API image `ferdignatius/sekkha-api:v1.0.0`.

### Fixed
- Landing page routing, auth redirect, and navigation scaffolding stabilized across modules.
