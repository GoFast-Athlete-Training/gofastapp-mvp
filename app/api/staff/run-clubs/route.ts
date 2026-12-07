export const dynamic = "force-dynamic";

import { listRunClubsForStaff } from "@/lib/activations/staff-catalog-handlers";
import { assertStaffBearerAuth } from "@/lib/training/training-engine-auth";
import { NextRequest } from "next/server";

/** GET — Sponsor Manage god view club picker (staff-forward). */
export async function GET(request: NextRequest) {
  const authError = await assertStaffBearerAuth(request);
  if (authError) return authError;
  return listRunClubsForStaff();
}