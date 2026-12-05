"use server";

import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!password || password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  if (password !== confirm) {
    return { error: "Passwords do not match." };
  }

  const { supabase, user } = await requireUser();

  const { error } = await supabase.auth.updateUser({
    password,
  });

  if (error) {
    console.error("Dashboard password update failed:", error);
    return { error: "Could not update your password. Please try again." };
  }

  // Protected profile flags are only written by the server (service role), never by the
  // student's own client. The password change above has already succeeded for this user.
  await createAdminClient()
    .from("profiles")
    .update({ must_change_password: false })
    .eq("id", user.id);

  revalidatePath("/dashboard");
  return { success: true };
}
