"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function resetPassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");


  if (!password) {
    return { error: "Password is required" };
  }

  if (password.length < 8) {
    return { error: "Password must be at least 8 characters" };
  }

  const supabase = await createClient();

  // The user should already be signed in via the auth callback
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "You must be authenticated to reset your password. Please request a new reset link." };
  }

  // Update the password
  const { error: updateError } = await supabase.auth.updateUser({
    password,
    // Clear must_change_password flag if set
    data: { must_change_password: false },
  });

  if (updateError) {
    console.error("Password reset update failed:", updateError);
    return { error: "Could not reset your password. Please request a new reset link and try again." };
  }

  // Also clear the flag in profiles table. Protected profile flags are written by the
  // server only; the password update above already succeeded for this user.
  await createAdminClient()
    .from("profiles")
    .update({ must_change_password: false })
    .eq("id", user.id);

  return { success: true };
}
