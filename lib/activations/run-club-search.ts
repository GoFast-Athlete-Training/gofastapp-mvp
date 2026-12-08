import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function searchRunClubsForActivation(q: string) {
  const query = q.trim();
  if (query.length < 2) {
    return NextResponse.json({ success: true, runClubs: [] });
  }

  const clubs = await prisma.run_clubs.findMany({
    where: {
      OR: [
        { name: { contains: query, mode: "insensitive" } },
        { slug: { contains: query, mode: "insensitive" } },
        { city: { contains: query, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      slug: true,
      name: true,
      city: true,
      state: true,
    },
    take: 20,
    orderBy: { name: "asc" },
  });

  return NextResponse.json({
    success: true,
    runClubs: clubs,
  });
}
