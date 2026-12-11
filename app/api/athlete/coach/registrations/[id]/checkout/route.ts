export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import {
  CoachTrainingCheckoutError,
  createCoachTrainingCheckoutSession,
} from "@/lib/athlete-coach/coach-training-checkout";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  if (!id?.trim()) {
    return NextResponse.json({ success: false, error: "id is required" }, { status: 400 });
  }

  let body: { successUrl?: string; cancelUrl?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  try {
    const result = await createCoachTrainingCheckoutSession({
      registrationId: id.trim(),
      payerAthleteId: auth.athlete.id,
      successUrl: body.successUrl,
      cancelUrl: body.cancelUrl,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof CoachTrainingCheckoutError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }
    const message = error instanceof Error ? error.message : "Failed to start checkout";
    console.error("POST /api/athlete/coach/registrations/[id]/checkout:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
