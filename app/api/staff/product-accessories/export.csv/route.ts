export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { createStaffProductHandlers } from "@/lib/product-catalog/staff-routes";

const handlers = createStaffProductHandlers("accessories");

export async function GET(request: NextRequest) {
  return handlers.exportCsv(request);
}
