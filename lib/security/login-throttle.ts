import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Failed sign-ins allowed for one email address inside the window before we pause it. */
export const LOGIN_FAILURE_LIMIT = 8;
export const LOGIN_FAILURE_WINDOW_MINUTES = 15;

/**
 * Soft per-email throttle built on the existing audit log (every failed sign-in is
 * already recorded there as USER_LOGIN_FAILED). Fails open: if the lookup itself errors,
 * sign-in proceeds and Supabase's own rate limiting still applies.
 */
export async function isLoginThrottled(email: string): Promise<boolean> {
  if (!email) return false;

  try {
    const since = new Date(Date.now() - LOGIN_FAILURE_WINDOW_MINUTES * 60_000).toISOString();
    const { count, error } = await createAdminClient()
      .from("audit_logs")
      .select("id", { count: "exact", head: true })
      .eq("action", "USER_LOGIN_FAILED")
      .eq("actor_email", email.slice(0, 320))
      .gte("created_at", since);

    if (error) {
      console.error("Login throttle lookup failed:", error);
      return false;
    }

    return (count ?? 0) >= LOGIN_FAILURE_LIMIT;
  } catch (error) {
    console.error("Login throttle lookup failed:", error);
    return false;
  }
}
