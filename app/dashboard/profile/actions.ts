"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

export async function updateProfile(formData: FormData) {
  const { supabase, user } = await requireUser();
  
  const full_name = String(formData.get("full_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();

  if (!full_name) {
    return { error: "Full name is required" };
  }

  if (full_name.length > 120) {
    return { error: "Full name must be 120 characters or fewer" };
  }

  if (phone.length > 30 || (phone && !/^[0-9+()\-\s]+$/.test(phone))) {
    return { error: "Please enter a valid phone number" };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ full_name, phone })
    .eq("id", user.id);

  if (error) {
    console.error("Profile update failed:", error);
    return { error: "Could not update your profile. Please try again." };
  }

  revalidatePath("/dashboard/profile");
  revalidatePath("/dashboard");
  return { success: true };
}
