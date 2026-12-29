import { NextRequest } from "next/server";
import { handleCatalogueCsvImport } from "@/lib/training/catalogue-csv-route-handler";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return handleCatalogueCsvImport(request);
}