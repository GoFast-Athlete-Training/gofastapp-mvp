import { redirect } from 'next/navigation';
import { clubManagerClubPath } from '@/lib/club-manager-paths';

export default function ClubOpportunitiesRetiredPage({ params }: { params: { slug: string } }) {
  redirect(clubManagerClubPath(params.slug, 'activations'));
}