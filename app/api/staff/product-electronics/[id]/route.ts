export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { createStaffProductHandlers } from "@/lib/product-catalog/staff-routes";

const handlers = createStaffProductHandlers("electronics");

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  const { id } = await context.params;
  return handlers.getById(request, id);
}

export async function PATCH(request: NextRequest, context: Ctx) {
  const { id } = await context.params;
  return handlers.patchById(request, id);
}

export async function DELETE(request: NextRequest, context: Ctx) {
  const { id } = await context.params;
  return handlers.deleteById(request, id);
}
