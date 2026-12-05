// Controls the lesson/class data served by tests/e2e/support/supabase-fixture-proxy.mjs.
// The app server reads public content through that proxy for both the server render and
// /api/public/site-content, so the HTML and the browser's refresh requests stay in sync.
//
// Requires E2E_FIXTURE_CONTROL_URL (e.g. http://127.0.0.1:54400) and an app server whose
// NEXT_PUBLIC_SUPABASE_URL points at the proxy. See docs/TESTING.md.

export type SettingRow = { key: string; value: string };
export type ClassRow = { id: string; name: string; description: string | null; is_active: boolean };

export const FIXTURE_CONTROL_URL = process.env.E2E_FIXTURE_CONTROL_URL || "";

async function put(body: unknown): Promise<void> {
  const res = await fetch(`${FIXTURE_CONTROL_URL}/__e2e/public-content`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`fixture proxy rejected scenario: HTTP ${res.status}`);
}

export function setPublicContent(settings: SettingRow[], classes: ClassRow[]): Promise<void> {
  return put({ mode: "ready", settings, classes });
}

export function failPublicContent(): Promise<void> {
  return put({ mode: "error" });
}

export function resetPublicContent(): Promise<void> {
  return put({ mode: "off" });
}
