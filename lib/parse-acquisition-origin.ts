import type { AthleteAcquisitionOrigin } from '@prisma/client';

export function parseAthleteAcquisitionOrigin(
  value: unknown
): AthleteAcquisitionOrigin | null {
  if (value === undefined || value === null) return null;
  const s = String(value).trim().toUpperCase().replace(/-/g, '_');
  if (s === 'ORGANIC') return 'ORGANIC';
  if (s === 'WAS_PROSPECTED' || s === 'PROSPECT' || s === 'WASPROSPECTED') {
    return 'WAS_PROSPECTED';
  }
  return null;
}