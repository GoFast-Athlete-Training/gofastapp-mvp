export const dynamic = "force-dynamic";

import {
  createActivationForStaff,
  listActivationOpportunities,
} from "@/lib/activations/staff-catalog-handlers";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  return listActivationOpportunities(request);
}

export async function POST(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  return createActivationForStaff(request);
}