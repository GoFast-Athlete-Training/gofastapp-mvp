export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { verifyInternalApiKey } from "@/lib/internal-api-auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const denied = verifyInternalApiKey(request);
  if (denied) return denied;

  const body = (await request.json()) as {
    athleteId?: string;
    amountCents?: number;
    companyPayoutId?: string;
    processedAt?: string;
  };

  const athleteId = body.athleteId?.trim();
  const amountCents = body.amountCents;
  const companyPayoutId = body.companyPayoutId?.trim();

  if (!athleteId || typeof amountCents !== "number" || amountCents <= 0) {
    return NextResponse.json(
      { success: false, error: "athleteId and positive amountCents are required" },
      { status: 400 },
    );
  }

  const processedAt = body.processedAt ? new Date(body.processedAt) : new Date();
  if (Number.isNaN(processedAt.getTime())) {
    return NextResponse.json({ success: false, error: "Invalid processedAt" }, { status: 400 });
  }

  const athlete = await prisma.athlete.findUnique({ where: { id: athleteId }, select: { id: true } });
  if (!athlete) {
    return NextResponse.json({ success: false, error: "Athlete not found" }, { status: 404 });
  }

  if (companyPayoutId) {
    const existing = await prisma.ambassador_payouts.findFirst({
      where: { companyPayoutId },
    });
    if (existing) {
      return NextResponse.json({ success: true, payout: existing, duplicate: true });
    }
  }

  const payout = await prisma.ambassador_payouts.create({
    data: {
      athleteId,
      amountCents,
      processedAt,
      companyPayoutId: companyPayoutId ?? null,
    },
  });

  return NextResponse.json({ success: true, payout });
}