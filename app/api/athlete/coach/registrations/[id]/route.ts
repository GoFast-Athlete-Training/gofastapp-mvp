export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { loadOpenCoachRegistrationSnapshot } from "@/lib/athlete-coach/coach-training-registration-read";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!id?.trim()) {
    return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
  }

  const registration = await loadOpenCoachRegistrationSnapshot(id.trim());
  if (!registration) {
    return NextResponse.json({ success: false, error: "Registration not found" }, { status: 404 });
  }

  return NextResponse.json({ success: true, registration });
}
