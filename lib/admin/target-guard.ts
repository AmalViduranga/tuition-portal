import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Student-management actions (reset password, deactivate, edit, delete) must never be
 * applied to an administrator account. Returns true only when the target exists and is
 * not an admin.
 */
export async function isNonAdminTarget(profileId: string): Promise<boolean> {
  if (!profileId) return false;

  const { data, error } = await createAdminClient()
    .from("profiles")
    .select("role")
    .eq("id", profileId)
    .maybeSingle();

  if (error || !data) return false;
  return String(data.role ?? "").trim().toLowerCase() !== "admin";
}
