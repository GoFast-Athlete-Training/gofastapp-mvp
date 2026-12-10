import { notFound } from 'next/navigation';
import PublicCoachingStorefront from '@/components/coaching/PublicCoachingStorefront';
import { loadPublicCoachPage } from '@/lib/athlete-coach/athlete-coach-service';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ handle: string }> };

export default async function CoachingStorefrontPage({ params }: Props) {
  const { handle } = await params;
  const page = await loadPublicCoachPage(handle);
  if (!page) notFound();
  return <PublicCoachingStorefront data={page} />;
}