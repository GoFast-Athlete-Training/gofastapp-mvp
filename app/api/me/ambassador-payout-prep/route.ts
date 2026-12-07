export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireAthleteFromBearer } from "@/lib/training/require-athlete";
import {
  deriveAmbassadorPayoutPrepStatus,
  isValidPaypalEmail,
} from "@/lib/ambassador-payout-prep";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { athlete } = auth;
  if (athlete.role !== "AMBASSADOR") {
    return NextResponse.json({
      success: true,
      ambassador: false,
      payoutPrepStatus: "MISSING" as const,
    });
  }

  const row = await prisma.athlete.findUnique({
    where: { id: athlete.id },
    select: {
      email: true,
      paypalEmail: true,
      ambassadorPayoutPrepCompletedAt: true,
    },
  });

  if (!row) {
    return NextResponse.json({ error: "Athlete not found" }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    ambassador: true,
    loginEmail: row.email,
    paypalEmail: row.paypalEmail,
    payoutPrepStatus: deriveAmbassadorPayoutPrepStatus(row),
    ambassadorPayoutPrepCompletedAt: row.ambassadorPayoutPrepCompletedAt?.toISOString() ?? null,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAthleteFromBearer(request);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { athlete } = auth;
  if (athlete.role !== "AMBASSADOR") {
    return NextResponse.json({ error: "Ambassador role required" }, { status: 403 });
  }

  const body = (await request.json()) as { paypalEmail?: string; confirmed?: boolean };
  if (!body.confirmed) {
    return NextResponse.json(
      { error: "You must confirm this is your PayPal account email" },
      { status: 400 },
    );
  }

  const paypalEmail = body.paypalEmail?.trim().toLowerCase() ?? "";
  if (!isValidPaypalEmail(paypalEmail)) {
    return NextResponse.json({ error: "Enter a valid PayPal email" }, { status: 400 });
  }

  const updated = await prisma.athlete.update({
    where: { id: athlete.id },
    data: {
      paypalEmail,
      ambassadorPayoutPrepCompletedAt: new Date(),
    },
    select: {
      email: true,
      paypalEmail: true,
      ambassadorPayoutPrepCompletedAt: true,
    },
  });

  return NextResponse.json({
    success: true,
    loginEmail: updated.email,
    paypalEmail: updated.paypalEmail,
    payoutPrepStatus: deriveAmbassadorPayoutPrepStatus(updated),
    ambassadorPayoutPrepCompletedAt: updated.ambassadorPayoutPrepCompletedAt?.toISOString() ?? null,
  });
}