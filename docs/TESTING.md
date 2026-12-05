# Testing Guide for Mathslk.online

This document explains the automated testing setup introduced to ensure reliability without risking the production database.

## Tools Chosen
- **Vitest**: Selected for ultra-fast execution of Unit and Component tests.
- **React Testing Library**: Allows testing React components exactly as a user interacts with them, promoting accessibility.
- **Playwright**: The modern standard for cross-browser End-to-End (E2E) testing. Selected for its excellent auto-waiting and built-in accessibility (Axe) support.

## Test Types
### 1. Unit Tests (`*.test.ts`)
Test pure business logic, input validation, date formatting, and utilities.
- **Run**: `npm run test:unit`

### 2. Component Tests (`*.test.tsx`)
Test individual UI components (e.g., buttons, navbars, forms) independently of the full application context.
- **Run**: `npm run test:unit`

### 3. End-to-End Tests (Playwright - `tests/e2e/`)
Test complete user journeys (e.g., Login -> Dashboard -> Logout).
- **Important**: Tests are configured NOT to run against the production database unless explicitly overridden, preventing destructive modifications.
- **Run**: `npm run test:e2e` (All browsers) or `npm run test:e2e:chromium` (Fast, local testing).
- **UI Mode**: `npm run test:e2e:ui` (Excellent for debugging and writing new tests).

### 4. Deterministic homepage tests (isolated fixture environment)
`tests/e2e/homepage-improvements.spec.ts` controls the lesson and class data for **both** the
server render and the browser's `/api/public/site-content` refreshes, so results never depend on
what is in a real database. Locally it skips (with a reason) unless `E2E_FIXTURE_CONTROL_URL` is set;
in CI, or with `E2E_REQUIRE_FIXTURE=1`, a missing or unreachable fixture **fails** the run with a clear message.

1. Start a disposable local Supabase stack (`npx supabase start` in a separate working folder,
   never linked to production).
2. Start the proxy: `node tests/e2e/support/supabase-fixture-proxy.mjs`
   (listens on `127.0.0.1:54400`, forwards to `SUPABASE_UPSTREAM`, default `http://127.0.0.1:54321`).
   It only answers the two public-content queries itself while a test has set a scenario;
   everything else passes through to the local stack.
3. Build and start the app with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54400` and the local
   stack's anon/service-role keys supplied as process environment variables (do not edit `.env`).
4. Run: `E2E_FIXTURE_CONTROL_URL=http://127.0.0.1:54400 npx playwright test tests/e2e/homepage-improvements.spec.ts --project=chromium --workers=1`

Scenarios are set from the tests with `setPublicContent`, `failPublicContent` and
`resetPublicContent` (`tests/e2e/support/public-content-fixture.ts`) and cover updates, empty
results, server-render errors and failed background refreshes.

### 5. Real sign-in journeys (disposable local Supabase only)
`tests/e2e/auth.test.ts` and `tests/e2e/dashboard-materials.test.ts` sign in as a real student, so
they run only against a disposable local Supabase stack with dedicated test accounts:
- `E2E_STUDENT_EMAIL` / `E2E_STUDENT_PASSWORD` — sign-in, arrival in the student area, logout.
- `E2E_MATERIALS_STUDENT_EMAIL` / `E2E_MATERIALS_STUDENT_PASSWORD` (optional) — the materials
  check. The single-device rule ends a student's other session on every sign-in, so use a
  second account when the specs run in parallel; otherwise it falls back to `E2E_STUDENT_*`.
- The materials student needs at least one released PDF.
Without these variables both specs skip (as they do in CI). Playback and downloaded-file checks
are part of the local disposable-stack rehearsal, not CI.

## Environment Setup
1. Copy `.env.test.example` to `.env.test`.
2. Fill in the required variables. **DO NOT USE REAL PRODUCTION CREDENTIALS.**
3. Create a dedicated `test_student@example.com` and `test_admin@example.com` in your Supabase project (preferably a staging/test project).

## Best Practices
- **Never mutate production data.** If an E2E test creates records (e.g., admin creating a user), it must run against a non-production Supabase instance.
- Avoid using `setTimeout` in E2E tests. Rely on Playwright's auto-waiting (e.g., `expect(locator).toBeVisible()`).
- Always try to select elements by accessible roles (e.g., `getByRole('button', { name: /login/i })`) instead of `data-testid` or CSS classes.

## GitHub Actions
Runs on pushes and pull requests to `main`: lint, build, unit tests, then Playwright (Chromium).
- The build and E2E steps use the local fixture proxy with **synthetic, non-secret** Supabase
  settings (`synthetic-ci-…`), so CI needs no production credentials and never reaches a real
  database. Playwright starts the proxy and the app itself (`webServer` in `playwright.config.ts`).
- The 17 homepage tests are required (`E2E_REQUIRE_FIXTURE=1`); a missing fixture fails the job.
- No student credentials exist in CI, so the three real sign-in tests skip there.
