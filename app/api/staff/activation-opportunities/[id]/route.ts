export const dynamic = "force-dynamic";

import {
  deleteActivationOpportunityForStaff,
  getActivationOpportunityForStaff,
  patchActivationOpportunityForStaff,
} from "@/lib/activations/staff-catalog-handlers";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { NextRequest } from "next/server";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  const { id } = await context.params;
  return getActivationOpportunityForStaff(id);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  const { id } = await context.params;
  return patchActivationOpportunityForStaff(id, request);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  const { id } = await context.params;
  return deleteActivationOpportunityForStaff(id);
}