import { verifyInternalApiKey } from "@/lib/internal-api-auth";
import { setNewsletterSubscribed } from "@/lib/newsletter/newsletter-contacts";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type RouteParams = { params: Promise<{ athleteId: string }> };

export async function PATCH(request: Request, { params }: RouteParams) {
  const authError = verifyInternalApiKey(request);
  if (authError) return authError;

  const { athleteId } = await params;
  if (!athleteId?.trim()) {
    return NextResponse.json({ success: false, error: "athleteId required" }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const subscribed = body.newsletterSubscribed;
  if (typeof subscribed !== "boolean") {
    return NextResponse.json(
      { success: false, error: "newsletterSubscribed boolean required" },
      { status: 400 },
    );
  }

  await setNewsletterSubscribed(athleteId.trim(), subscribed);

  return NextResponse.json({ success: true, athleteId: athleteId.trim(), newsletterSubscribed: subscribed });
}