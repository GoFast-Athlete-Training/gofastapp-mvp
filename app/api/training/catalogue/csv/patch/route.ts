import { NextRequest } from "next/server";
import { handleCatalogueCsvImport } from "@/lib/training/catalogue-csv-route-handler";

export const dynamic = "force-dynamic";

/** @deprecated Use POST /api/training/catalogue/csv/import — same upsert handler. */
export async function POST(request: NextRequest) {
  return handleCatalogueCsvImport(request);
}