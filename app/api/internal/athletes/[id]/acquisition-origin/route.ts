import { verifyInternalApiKey } from '@/lib/internal-api-auth';
import { parseAthleteAcquisitionOrigin } from '@/lib/parse-acquisition-origin';
import { prisma } from '@/lib/prisma';
import { NextResponse } from 'next/server';

type RouteParams = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: RouteParams) {
  const authError = verifyInternalApiKey(request);
  if (authError) return authError;

  const { id } = await params;
  if (!id?.trim()) {
    return NextResponse.json({ success: false, error: 'Missing athlete id' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const origin = parseAthleteAcquisitionOrigin(body.acquisitionOrigin);
  if (!origin) {
    return NextResponse.json(
      { success: false, error: 'acquisitionOrigin must be ORGANIC or WAS_PROSPECTED' },
      { status: 400 },
    );
  }

  try {
    await prisma.athlete.update({
      where: { id },
      data: { acquisitionOrigin: origin },
      select: { id: true },
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'Athlete not found' }, { status: 404 });
  }
}