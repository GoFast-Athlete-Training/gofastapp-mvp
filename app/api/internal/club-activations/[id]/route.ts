export const dynamic = "force-dynamic";

import { getClubActivationForStaff } from "@/lib/activations/staff-catalog-handlers";
import { verifyInternalApiKey } from "@/lib/internal-api-auth";
import { NextRequest } from "next/server";

/** Machine lane only. Sponsor Manage uses GET /api/staff/club-activations/[id]. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authError = verifyInternalApiKey(request);
  if (authError) return authError;
  const { id } = await context.params;
  return getClubActivationForStaff(id);
}