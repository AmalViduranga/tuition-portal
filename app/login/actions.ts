"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import crypto from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAuditLog } from "@/lib/audit/audit-log";
import { safeNextPath } from "@/lib/utils/safe-redirect";
import { userAgentFingerprintHash } from "@/lib/security/ua-fingerprint";
import { isLoginThrottled } from "@/lib/security/login-throttle";

export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(formData.get("next"), "/dashboard");

  // Soft per-email throttle on top of Supabase's own per-IP rate limiting.
  if (await isLoginThrottled(email)) {
    redirect("/login?error=rate_limited");
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    await createAuditLog({
      action: "USER_LOGIN_FAILED",
      actorEmail: email.slice(0, 320),
      actorRole: null,
      targetType: "auth",
      targetLabel: email.slice(0, 320),
      metadata: { reason: error?.message || "invalid_credentials" },
    });
    // The visitor only ever sees a fixed message; the provider's wording stays in the audit log.
    redirect(`/login?error=${error?.status === 429 ? "rate_limited" : "invalid_credentials"}`);
  }

  const user = data.user;

  if (!user) {
    redirect("/login?error=session_unavailable");
  }

  // Server-side role lookup prevents relying only on client-side route checks.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, must_change_password")
    .eq("id", user.id)
    .maybeSingle();

  // An account without a readable profile is never given a role here. Profiles are
  // created by an administrator (lib/admin/create-student-account.ts); roles are
  // assigned in the database only.
  if (!profile) {
    await createAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: null,
      action: "USER_LOGIN_FAILED",
      targetType: "user",
      targetId: user.id,
      metadata: { reason: profileError ? "profile_lookup_failed" : "missing_profile" },
    });
    await supabase.auth.signOut();
    return redirect(`/login?error=${profileError ? "session_unavailable" : "account_not_set_up"}`);
  }

  // Normalize role for comparison (handle case sensitivity, whitespace)
  const userRole = profile?.role?.trim().toLowerCase();

  await createAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: userRole || "student",
    action: "USER_LOGIN",
    targetType: "user",
    targetId: user.id,
  });

  // Auto-bootstrap logic removed for security.
  // Admins must be manually assigned via database query.
  if (userRole !== "admin") {
    // We retain the fallback check to ensure the user at least gets a profile
    // if the trigger failed, which we already handled above.
  }

  // Admins go to admin dashboard
  if (userRole === "admin") {
    return redirect("/admin");
  }

  // --- SINGLE DEVICE RESTRICTION FOR STUDENTS ---
  // Set before any further redirect, so students sent to /change-password on their
  // first sign-in are covered by the lock as well.
  if (userRole === "student") {
    const lockId = crypto.randomUUID();

    // Browser family + OS only, so automatic browser updates don't log students out.
    const headersList = await headers();
    const uaHash = userAgentFingerprintHash(headersList.get("user-agent"));

    const adminSupabase = createAdminClient();
    const { error: lockError } = await adminSupabase
      .from("profiles")
      .update({
        current_session_lock: lockId,
        current_session_user_agent_hash: uaHash
      })
      .eq("id", user.id);

    if (lockError) {
      console.error("Failed to set student session lock:", lockError);
    }

    const cookieStore = await cookies();
    cookieStore.set("student_session_lock", lockId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7 // 1 week
    });
  }
  // ----------------------------------------------

  // Check if student must change password on first login
  if (profile?.must_change_password) {
    return redirect("/change-password?required=true");
  }

  // Prevent non-admins from accessing admin routes
  if (next.startsWith("/admin")) {
    return redirect("/dashboard");
  }


  // Students go to their intended destination or dashboard
  return redirect(next);
}

export async function logout() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  
  if (user) {
    // Clear session lock on logout for students
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    
    await createAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: profile?.role || "student",
      action: "USER_LOGOUT",
      targetType: "user",
      targetId: user.id,
    });

    if (profile?.role === "student") {
      const adminSupabase = createAdminClient();
      await adminSupabase
        .from("profiles")
        .update({ current_session_lock: null, current_session_user_agent_hash: null })
        .eq("id", user.id);
      
      const cookieStore = await cookies();
      cookieStore.delete("student_session_lock");
    }
  }

  await supabase.auth.signOut();
  redirect("/");
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (password.length < 8) {
    return redirect("/change-password?error=password_too_short");
  }

  if (password !== confirmPassword) {
    return redirect("/change-password?error=password_mismatch");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return redirect("/login");
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return redirect("/change-password?error=update_failed");
  }

  // Protected profile flags are written by the server only; the password change above
  // has already succeeded for this user.
  await createAdminClient().from("profiles").update({ must_change_password: false }).eq("id", user.id);

  // We need to fetch role
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();

  await createAuditLog({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: profile?.role || "student",
    action: "PASSWORD_CHANGED",
    targetType: "user",
    targetId: user.id,
  });

  return redirect("/dashboard");
}
