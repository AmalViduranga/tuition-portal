import { test, expect } from '@playwright/test';

// Requires a dedicated test student with at least one released PDF material, on a disposable
// local Supabase stack (see docs/TESTING.md).
// The single-device rule ends a student's other session on every sign-in, so when specs run in
// parallel this file should use its own account (E2E_MATERIALS_STUDENT_*); it falls back to the
// shared E2E_STUDENT_* account, which is fine for serial runs.
const email = process.env.E2E_MATERIALS_STUDENT_EMAIL || process.env.E2E_STUDENT_EMAIL;
const password = process.env.E2E_MATERIALS_STUDENT_PASSWORD || process.env.E2E_STUDENT_PASSWORD;
const runAuthTests = !!email && !!password;

test.describe('Dashboard Recent Materials', () => {
  test.skip(!runAuthTests, 'Needs a dedicated test student on a disposable Supabase stack (E2E_MATERIALS_STUDENT_* or E2E_STUDENT_*).');

  test('A recent material opens through the secure route and serves the PDF for preview and download', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email Address').fill(email!);
    await page.getByLabel('Password', { exact: true }).fill(password!);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await expect(page.getByRole('heading', { name: 'Recent Materials' })).toBeVisible();
    const material = page.locator('a[href*="/api/student/materials/"]').first();
    await expect(material, 'the test student needs at least one released material').toBeVisible();

    // The link never exposes a storage URL; it points at the access-checked route.
    const href = await material.getAttribute('href');
    expect(href).toMatch(/^\/api\/student\/materials\/[0-9a-f-]{36}\/download\?action=view$/);

    // Preview: the route checks access, then redirects to a short-lived signed URL.
    const view = await page.request.get(href!, { maxRedirects: 0 });
    expect(view.status()).toBe(307);
    const signedView = view.headers()['location'];
    expect(signedView).toContain('/storage/v1/object/sign/');
    expect(signedView).not.toContain('/object/public/');
    const preview = await page.request.get(signedView);
    expect(preview.ok()).toBe(true);
    expect(preview.headers()['content-type']).toContain('application/pdf');
    expect((await preview.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Download: same route with action=download returns the file as an attachment.
    const dl = await page.request.get(href!.replace('action=view', 'action=download'), { maxRedirects: 0 });
    expect(dl.status()).toBe(307);
    const file = await page.request.get(dl.headers()['location']);
    expect(file.ok()).toBe(true);
    expect(file.headers()['content-disposition'] ?? '').toMatch(/attachment/i);
    expect((await file.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });
});
