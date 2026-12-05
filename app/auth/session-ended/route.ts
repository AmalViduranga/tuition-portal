import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  evaluateSessionLock,
  SESSION_END_MESSAGES,
  SESSION_LOCK_COOKIE,
  type SessionEndReason,
} from "@/lib/security/session-lock";

/**
 * Ends a stale student session (single-device lock).
 *
 * Pages detect a stale session but cannot change cookies while rendering, so they redirect
 * here. This handler re-checks the lock itself (the query parameter is only a hint), and
 * only when this browser's session really is stale it:
 *   - signs out THIS session only (scope "local"), so the newer device stays signed in,
 *   - deletes this browser's lock cookie,
 *   - leaves the database lock (owned by the newer device) untouched,
 *   - sends the visitor to /login with the matching message.
 * A session that is not stale is never signed out here (so the URL cannot be abused to log
 * people out); it is sent back to the dashboard.
 */
export const dynamic = "force-dynamic";

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function loginRedirect(request: NextRequest, reason: SessionEndReason | null) {
  const url = new URL("/login", request.url);
  if (reason) url.searchParams.set("error", SESSION_END_MESSAGES[reason]);
  return noStore(NextResponse.redirect(url));
}

export async function GET(request: NextRequest) {
  const hinted = request.nextUrl.searchParams.get("reason");
  const hintReason: SessionEndReason | null =
    hinted === "other-device" || hinted === "device-changed" ? hinted : null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Already signed out (for example the session was ended in another tab).
  if (!user) return loginRedirect(request, hintReason);

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, current_session_lock, current_session_user_agent_hash")
    .eq("id", user.id)
    .maybeSingle();

  const cookieStore = await cookies();
  const lock = evaluateSessionLock(
    profile,
    cookieStore.get(SESSION_LOCK_COOKIE)?.value,
    request.headers.get("user-agent"),
  );

  if (!lock.stale) {
    return noStore(NextResponse.redirect(new URL("/dashboard", request.url)));
  }

  // Revoke only this browser's session; other devices keep their sessions and refresh tokens.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    console.error("Failed to end stale session:", error.message);
  }
  cookieStore.delete(SESSION_LOCK_COOKIE);

  return loginRedirect(request, lock.reason);
}
