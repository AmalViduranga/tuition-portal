import { NextRequest, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { loadStudentRecordings } from "@/lib/recordings/student-recordings";

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await requireUser();
    const url = new URL(request.url);
    const classId = url.searchParams.get("class_id");

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("is_active")
      .eq("id", user.id)
      .single();

    if (profileError) throw profileError;

    if (!profile?.is_active) {
      return NextResponse.json({ error: "Account is inactive" }, { status: 403 });
    }

    const data = await loadStudentRecordings(supabase, user.id, classId || undefined);

    return NextResponse.json({
      recordings: data.recordings,
      accessible_classes: data.accessible_classes,
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Error loading student recordings:", error);
    return NextResponse.json(
      { error: "Could not load recordings. Please try again." },
      { status: 500 },
    );
  }
}
