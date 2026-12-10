import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import AthleteAppShell from '@/components/athlete/AthleteAppShell';
import CoachingPublicShell from '@/components/coaching/CoachingPublicShell';
import { isCoachesPublicHost } from '@/lib/coaching-host';

export const dynamic = 'force-dynamic';

export default async function CoachingPublicLayout({ children }: { children: ReactNode }) {
  const host = (await headers()).get('host') || '';
  if (isCoachesPublicHost(host)) {
    return <CoachingPublicShell>{children}</CoachingPublicShell>;
  }
  return <AthleteAppShell>{children}</AthleteAppShell>;
}