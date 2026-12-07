export const dynamic = "force-dynamic";

import { listClubActivationsForStaff } from "@/lib/activations/staff-catalog-handlers";
import { verifyInternalApiKey } from "@/lib/internal-api-auth";
import { NextRequest, NextResponse } from "next/server";

/** Machine lane only. Sponsor Manage uses GET /api/staff/club-activations. */
export async function GET(request: NextRequest) {
  const authError = verifyInternalApiKey(request);
  if (authError) return authError;
  return listClubActivationsForStaff(request);
}