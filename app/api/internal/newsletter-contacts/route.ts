import { verifyInternalApiKey } from "@/lib/internal-api-auth";
import { listNewsletterAppUserContacts } from "@/lib/newsletter/newsletter-contacts";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = verifyInternalApiKey(request);
  if (authError) return authError;

  const contacts = await listNewsletterAppUserContacts();
  const subscribed = contacts.filter((c) => c.newsletterSubscribed);

  return NextResponse.json({
    success: true,
    contacts,
    total: contacts.length,
    subscribedCount: subscribed.length,
    excludedCount: contacts.length - subscribed.length,
  });
}