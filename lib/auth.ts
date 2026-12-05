import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { userAgentFingerprintHash } from "@/lib/security/ua-fingerprint";
import { evaluateSessionLock, SESSION_LOCK_COOKIE, sessionEndedPath } from "@/lib/security/session-lock";

export type AppRole = "admin" | "student";

export async function getCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function getCurrentUserRole(userId: string): Promise<AppRole | null> {
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", userId)
    .single();

  return (profile?.role as AppRole | undefined) ?? null;
}

export async function isActiveStudent(userId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", userId)
    .single();

  return profile?.is_active ?? false;
}

export async function requireUser() {
  const { supabase, user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  // Check if student account is active and single session lock
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active, role, current_session_lock, current_session_user_agent_hash")
    .eq("id", user.id)
    .single();

  if (profile?.role === "student") {
    if (!profile?.is_active) {
      redirect("/inactive-account");
    }

    // --- SINGLE DEVICE LOCK CHECK ---
    // Pages cannot change cookies while rendering, so a stale session is handed to the
    // /auth/session-ended route handler, which re-checks it and signs out only this session.
    const cookieStore = await cookies();
    const lockId = cookieStore.get(SESSION_LOCK_COOKIE)?.value;
    const headersList = await headers();
    const userAgent = headersList.get("user-agent");
    const lock = evaluateSessionLock(profile, lockId, userAgent);

    if (lock.stale) {
      redirect(sessionEndedPath(lock.reason));
    }

    if (profile.current_session_user_agent_hash) {
      if (lock.uaMatch === "legacy-match") {
        // Session created before the browser+OS fingerprint existed. Upgrade it in place
        // so a later browser update doesn't log the student out. Best effort only.
        try {
          await createAdminClient()
            .from("profiles")
            .update({ current_session_user_agent_hash: userAgentFingerprintHash(userAgent) })
            .eq("id", user.id)
            .eq("current_session_user_agent_hash", profile.current_session_user_agent_hash);
        } catch (error) {
          console.error("Failed to upgrade session fingerprint:", error);
        }
      }
    }
    // --------------------------------
  }

  return { supabase, user };
}

export async function requireAdmin() {
  const { supabase, user } = await requireUser();
  // Server-side role gate for sensitive admin pages and data access.
  const role = await getCurrentUserRole(user.id);

  if (role !== "admin") {
    redirect("/dashboard");
  }

  return { supabase, user };
}

export async function requireAdminApi() {
  const { supabase, user } = await getCurrentUser();

  if (!user) {
    return { ok: false, error: "Unauthorized", status: 401 };
  }

  const role = await getCurrentUserRole(user.id);
  if (role !== "admin") {
    return { ok: false, error: "Forbidden", status: 403 };
  }

  return { ok: true, supabase, user };
}
