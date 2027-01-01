export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { uniqueActivationSlug } from "@/lib/activations/activation-slug";
import { parseCivilDay } from "@/lib/activations/civil-day";
import { brandParticipates, parseParticipatingClubs } from "@/lib/activations/participation";
import { clubCreatedAuthorship } from "@/lib/activations/runhuddle-meta";
import { serializeOpportunity } from "@/lib/activations/serialize";
import { activationSlugTaken } from "@/lib/activations/slug-available";
import { activationShareUrl } from "@/lib/activations/share-url";
import { leaderAuthFailureResponse, requireRunClubLeader } from "@/lib/run-club-leader-auth";
import { prisma } from "@/lib/prisma";

function clubMineRow(
  row: Awaited<ReturnType<typeof prisma.runhuddle_activations.findFirst>>,
  clubId: string,
) {
  if (!row) return null;
  const snap = serializeOpportunity(row);
  const created = row.authorType === "CLUB" && row.authorId === clubId;
  return {
    id: snap.id,
    runClubId: clubId,
    athleteId: "",
    origin: created ? ("CREATED" as const) : ("CLAIMED" as const),
    opportunityId: snap.id,
    slug: snap.slug,
    name: snap.name,
    description: snap.description,
    proposedDay: snap.proposedDay,
    city: snap.city,
    state: snap.state,
    regionSlug: snap.regionSlug,
    linkedClubs: snap.linkedClubs,
    shareUrl: activationShareUrl(snap.slug),
    createdAt: snap.imprintedAt,
  };
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireRunClubLeader(request, { slug });
  if ("error" in auth) return leaderAuthFailureResponse(auth);

  const rows = await prisma.runhuddle_activations.findMany({
    where: { lifecycle: { not: "cancelled" } },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const activations = rows
    .filter((row) => {
      if (row.authorType === "CLUB" && row.authorId === auth.club.id) return true;
      const clubs = parseParticipatingClubs(row.participatingClubs);
      return (
        row.coordinatorRunClubId === auth.club.id ||
        clubs.some((c) => c.runClubId === auth.club.id)
      );
    })
    .map((row) => clubMineRow(row, auth.club.id))
    .filter(Boolean);

  return NextResponse.json({ success: true, activations });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireRunClubLeader(request, { slug });
  if ("error" in auth) return leaderAuthFailureResponse(auth);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const conceptRaw =
    typeof body.concept === "string"
      ? body.concept.trim()
      : typeof body.description === "string"
        ? body.description.trim()
        : "";
  if (!name) return NextResponse.json({ success: false, error: "name is required" }, { status: 400 });
  if (!conceptRaw) {
    return NextResponse.json({ success: false, error: "concept is required" }, { status: 400 });
  }

  const authorship = clubCreatedAuthorship(auth.club.id);
  const row = await prisma.runhuddle_activations.create({
    data: {
      slug: await uniqueActivationSlug(name, activationSlugTaken),
      name,
      concept: conceptRaw,
      proposedDay: parseCivilDay(body.proposedDay),
      city: typeof body.city === "string" && body.city.trim() ? body.city.trim() : null,
      state: typeof body.state === "string" && body.state.trim() ? body.state.trim() : null,
      coordinatorRunClubId: auth.club.id,
      coordinatorName: auth.club.name,
      authorType: authorship.authorType,
      authorId: authorship.authorId,
      authorshipBoundary: authorship.authorshipBoundary,
      visibility: "draft",
      lifecycle: "draft",
    },
  });

  return NextResponse.json({
    success: true,
    activation: clubMineRow(row, auth.club.id),
  });
}