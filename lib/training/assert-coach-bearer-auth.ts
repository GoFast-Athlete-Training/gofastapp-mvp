import { adminAuth } from "@/lib/firebaseAdmin";
import { getCoachByFirebaseId } from "@/lib/domain-coach";
import { prisma } from "@/lib/prisma";

export type CoachAuthSuccess = {
  coach: NonNullable<Awaited<ReturnType<typeof getCoachByFirebaseId>>>;
  uid: string;
};

export type CoachAuthFailure = {
  error: string;
  status: 401 | 403 | 404;
};

export async function requireCoachFromBearer(
  request: Request,
): Promise<CoachAuthSuccess | CoachAuthFailure> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { error: "Unauthorized", status: 401 };
  }

  let uid: string;
  try {
    uid = (await adminAuth.verifyIdToken(authHeader.slice(7))).uid;
  } catch {
    return { error: "Invalid token", status: 401 };
  }

  const coach = await getCoachByFirebaseId(uid);
  if (!coach || !coach.isActive) {
    return { error: "Coach seat required", status: 403 };
  }

  return { coach, uid };
}

export async function assertCoachClientAthlete(coachId: string, athleteId: string): Promise<boolean> {
  const link = await prisma.coach_client_athletes.findUnique({
    where: { coachId_athleteId: { coachId, athleteId } },
    select: { id: true },
  });
  return link != null;
}