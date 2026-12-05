import { test, expect, type Page } from '@playwright/test';

// Real sign-in journeys. Run them against a disposable local Supabase stack with a dedicated
// test student (see docs/TESTING.md) — never against production accounts.
const runAuthTests = !!process.env.E2E_STUDENT_EMAIL && !!process.env.E2E_STUDENT_PASSWORD;

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

test.describe('Authentication Flows', () => {
  test.skip(!runAuthTests, 'Needs a dedicated test student on a disposable Supabase stack (E2E_STUDENT_EMAIL / E2E_STUDENT_PASSWORD).');

  test('Student signs in, reaches the student area, signs out, and is kept out afterwards', async ({ page }) => {
    await signIn(page, process.env.E2E_STUDENT_EMAIL!, process.env.E2E_STUDENT_PASSWORD!);

    // Arrival in the authenticated student area
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('navigation', { name: 'Student portal sections' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good (morning|afternoon|evening)/);
    const signOut = page.getByRole('button', { name: 'Sign out' });
    await expect(signOut).toBeVisible();

    // Logout returns to the public homepage
    await signOut.click();
    await expect(page).toHaveURL(/\/$/);

    // Protected pages now require signing in again
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });

  test('Wrong credentials stay on the login page with a fixed error message', async ({ page }) => {
    // A non-existent address, so failed attempts never count against the real test student.
    await signIn(page, 'nobody.e2e@example.invalid', 'not-the-password');
    await expect(page).toHaveURL(/\/login\?error=invalid_credentials$/);
    // (Next.js also renders a route-announcer with role="alert", so match the error by its text.)
    await expect(page.getByRole('alert').filter({ hasText: 'Incorrect email or password.' })).toBeVisible();
  });
});
