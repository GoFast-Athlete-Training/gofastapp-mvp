export const dynamic = "force-dynamic";

import { patchClubActivationClubsForStaff } from "@/lib/activations/staff-catalog-handlers";
import { verifyInternalApiKey } from "@/lib/internal-api-auth";
import { NextRequest } from "next/server";

/** Machine lane only. Sponsor Manage uses PATCH /api/staff/club-activations/[id]/clubs. */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const authError = verifyInternalApiKey(request);
  if (authError) return authError;
  const { id } = await context.params;
  return patchClubActivationClubsForStaff(id, request);
}