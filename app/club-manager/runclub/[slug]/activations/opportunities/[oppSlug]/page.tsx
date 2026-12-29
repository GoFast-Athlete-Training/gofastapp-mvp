import { redirect } from 'next/navigation';
import { clubManagerClubPath } from '@/lib/club-manager-paths';

export default function ClubOpportunityDetailRetiredPage({
  params,
}: {
  params: { slug: string; oppSlug: string };
}) {
  redirect(clubManagerClubPath(params.slug, 'activations'));
}