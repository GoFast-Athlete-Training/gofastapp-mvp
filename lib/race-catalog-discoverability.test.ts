import { describe, expect, it } from 'vitest';
import {
  discoverCatalogWhere,
  userScopedRegistryWhere,
} from './race-catalog-discoverability';

describe('discoverCatalogWhere', () => {
  it('requires published staff-promoted rows', () => {
    expect(discoverCatalogWhere()).toEqual({
      publishingStatus: 'published',
      isCancelled: false,
      companyRaceId: { not: null },
      sourceDiscoveryReady: true,
    });
  });

  it('merges extra filters', () => {
    expect(discoverCatalogWhere({ city: { contains: 'Boston' } })).toMatchObject({
      city: { contains: 'Boston' },
      companyRaceId: { not: null },
    });
  });
});

describe('userScopedRegistryWhere', () => {
  it('marks personal rows as user-generated', () => {
    expect(userScopedRegistryWhere()).toEqual({
      publishingStatus: 'usergenerated',
      authorType: 'ATHLETE',
    });
  });
});