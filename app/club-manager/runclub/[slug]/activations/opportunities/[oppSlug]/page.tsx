import { redirect } from 'next/navigation';
import { clubManagerClubPath } from '@/lib/club-manager-paths';

export default async function ClubOpportunityDetailRetiredPage({
  params,
}: {
  params: Promise<{ slug: string; oppSlug: string }>;
}) {
  const { slug } = await params;
  redirect(clubManagerClubPath(slug, 'activations'));
}