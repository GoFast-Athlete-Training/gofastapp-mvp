import { prisma } from '@/lib/prisma';
import { GOFAST_COMPANY_ID } from '@/lib/goFastCompanyConfig';
import { upsertAthleteProductRole } from '@/lib/athlete-product-roles';
import { ensureAthleteCoachProfile } from '@/lib/athlete-coach/athlete-coach-service';

export const platformAthleteLinkPreviewSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  gofastHandle: true,
  photoURL: true,
  firebaseId: true,
} as const;

export type PlatformAthleteLinkPreview = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  gofastHandle: string | null;
  photoURL: string | null;
};

export function toPublicAthleteLinkPreview(
  row: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    gofastHandle: string | null;
    photoURL: string | null;
  } | null
): PlatformAthleteLinkPreview | null {
  if (!row) return null;
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    gofastHandle: row.gofastHandle,
    photoURL: row.photoURL,
  };
}

export async function resolveGofastCompanyForCoachLanes(): Promise<{ id: string } | null> {
  let company = await prisma.go_fast_companies.findUnique({
    where: { id: GOFAST_COMPANY_ID },
    select: { id: true },
  });
  if (!company) {
    company = await prisma.go_fast_companies.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
  }
  return company;
}

export type ProvisionCoachLanesInput = {
  athleteId: string;
  firebaseId: string;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  photoURL?: string | null;
};

/** COACH product role, coach profile shell, Prod training `coaches` row — no Athlete create. */
export async function provisionCoachLanesForAthlete(
  input: ProvisionCoachLanesInput
): Promise<{ prodCoachId: string }> {
  const company = await resolveGofastCompanyForCoachLanes();
  if (!company) {
    throw new Error('No GoFast company configured');
  }

  const { athleteId, firebaseId } = input;
  const email = input.email?.trim() || null;
  const firstName = input.firstName?.trim() || null;
  const lastName = input.lastName?.trim() || null;
  const picture = input.photoURL?.trim() || null;

  await upsertAthleteProductRole(athleteId, 'COACH');
  await ensureAthleteCoachProfile(athleteId);

  const existingProdCoach = await prisma.coach.findUnique({
    where: { firebaseId },
    select: { id: true },
  });

  const coachUpdate: Record<string, unknown> = { companyId: company.id };
  const coachCreate: Record<string, unknown> = {
    firebaseId,
    companyId: company.id,
    email,
    firstName,
    lastName,
    photoURL: picture,
  };

  if (email) coachUpdate.email = email;
  if (firstName) coachUpdate.firstName = firstName;
  if (lastName) coachUpdate.lastName = lastName;
  if (picture && !existingProdCoach) coachUpdate.photoURL = picture;

  const prodCoach = await prisma.coach.upsert({
    where: { firebaseId },
    create: coachCreate as Parameters<typeof prisma.coach.create>[0]['data'],
    update: coachUpdate,
    select: { id: true },
  });

  return { prodCoachId: prodCoach.id };
}

export async function verifyPlatformBearer(
  request: Request
): Promise<{ ok: true; uid: string } | { ok: false; status: number; error: string }> {
  const authHeader = request.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  const { adminAuth } = await import('@/lib/firebaseAdmin');
  try {
    const decoded = await adminAuth.verifyIdToken(authHeader.slice(7));
    return { ok: true, uid: decoded.uid };
  } catch {
    return { ok: false, status: 401, error: 'Invalid token' };
  }
}