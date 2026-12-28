export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import {
  applyPhaseWorkoutCsv,
  buildPhaseWorkoutLlmPacket,
  exportPhaseWorkoutCsv,
  PHASE_WORKOUT_CSV_TEMPLATE,
  previewPhaseWorkoutCsv,
} from "@/lib/training/phase-preset-workout-csv";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  const { id } = await params;
  const format = request.nextUrl.searchParams.get("format")?.trim() ?? "csv";

  const phase = await prisma.phase_preset.findUnique({
    where: { id },
    select: { name: true },
  });
  if (!phase) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  const safeName = phase.name.replace(/[^a-z0-9]+/gi, "-").slice(0, 40) || id;

  if (format === "packet") {
    const packet = await buildPhaseWorkoutLlmPacket(id);
    return new NextResponse(packet, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="phase-${safeName}-packet.txt"`,
      },
    });
  }

  if (format === "template") {
    return new NextResponse(PHASE_WORKOUT_CSV_TEMPLATE, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="phase-workout-template.csv"`,
      },
    });
  }

  const csv = await exportPhaseWorkoutCsv(id);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="phase-${safeName}-workouts.csv"`,
    },
  });
}

export async function POST(request: NextRequest, { params }: Params) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  const { id } = await params;

  const contentType = request.headers.get("content-type") ?? "";
  let csvText = "";
  let action: "preview" | "apply" = "apply";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as {
      csvText?: string;
      action?: string;
    };
    csvText = typeof body.csvText === "string" ? body.csvText : "";
    action = body.action === "preview" ? "preview" : "apply";
  } else {
    csvText = await request.text();
  }

  if (!csvText.trim()) {
    return NextResponse.json({ success: false, error: "csvText required" }, { status: 400 });
  }

  if (action === "preview") {
    const preview = await previewPhaseWorkoutCsv(csvText);
    return NextResponse.json({ success: true, preview });
  }

  const result = await applyPhaseWorkoutCsv(id, csvText);
  if (!result.ok) {
    return NextResponse.json({ success: false, errors: result.errors }, { status: 400 });
  }
  return NextResponse.json({ success: true, count: result.count });
}