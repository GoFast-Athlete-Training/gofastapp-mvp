import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { normalizeCrewResponse } from './normalize-prisma';
import { secondsToPace } from '@/utils/formatPace';
import { sendAppNotification } from '@/lib/app-notifications/send';
import { inferRegionSlugFromCitySlug } from '@/lib/region-slug';
import { isDateKey } from '@/lib/calendar-date';
import { isValidIanaTimezone } from '@/lib/city-run/normalize-event-timezone';

/**
 * Generate a shareable invite link for a RunCrew using handle
 * Server-side helper function for generating join links
 * 
 * @param handle - The RunCrew handle (public-facing identifier)
 * @returns The join link path: /join/runcrew/{handle}
 * 
 * @example
 * const link = getRunCrewJoinLink('boston-runners');
 * // Returns: '/join/runcrew/boston-runners'
 */
export function getRunCrewJoinLink(handle: string): string {
  if (!handle) {
    throw new Error('handle is required');
  }
  return `/join/runcrew/${handle}`;
}

/** Normalize crew name/handle lookup input for fuzzy matching. */
export function normalizeCrewLookupText(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[\s_\-./]+/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const MIN_CREW_LOOKUP_LENGTH = 2;

/**
 * Resolve RunCrew by handle (public-facing identifier)
 * Returns the runCrewId for internal use
 * 
 * @param handle - The RunCrew handle (lowercase, unique)
 * @returns The runCrewId or null if not found
 */
export async function resolveRunCrewByHandle(handle: string): Promise<string | null> {
  if (!handle) {
    return null;
  }
  
  const crew = await prisma.run_crews.findUnique({
    where: { handle: handle.toLowerCase() },
    select: { id: true },
  });
  
  return crew?.id || null;
}

/**
 * Get public metadata by handle
 * Fetches minimal crew metadata using handle instead of ID
 * 
 * @param handle - The RunCrew handle
 * @returns Public metadata or null if not found
 */
export async function getCrewPublicMetadataByHandle(handle: string) {
  try {
    const crew = await prisma.run_crews.findUnique({
      where: { handle: handle.toLowerCase() },
      select: {
        id: true,
        handle: true,
        name: true,
        description: true,
        logo: true,
        icon: true,
        joinCode: true,
        city: true,
        state: true,
        easyMilesPace: true, // Seconds per mile
        crushingItPace: true, // Seconds per mile
        purpose: true, // Array of Purpose enum
        // Include leader via memberships (run_crew_managers is deprecated)
        run_crew_memberships: {
          where: { role: 'admin' },
          take: 1, // Only need first admin
          select: {
            Athlete: {
              select: {
                firstName: true,
                lastName: true,
                bio: true,
                photoURL: true,
              },
            },
          },
        },
        // Exclude: memberships, messages, announcements, runs, etc.
      },
    });

    if (!crew) {
      return null;
    }

    // Extract leader from memberships (run_crew_managers is deprecated)
    // Safely handle: no memberships, no admin, or relation failure
    const adminMembership = crew.run_crew_memberships?.[0];
    const leader = adminMembership?.Athlete || null;

    // Return only public fields
    return {
      id: crew.id,
      handle: crew.handle,
      name: crew.name,
      description: crew.description,
      logo: crew.logo,
      icon: crew.icon,
      joinCode: crew.joinCode,
      city: crew.city,
      state: crew.state,
      easyMilesPace: crew.easyMilesPace,
      crushingItPace: crew.crushingItPace,
      purpose: crew.purpose,
      leader: leader ? {
        name: `${leader.firstName || ''} ${leader.lastName || ''}`.trim() || 'RunCrew Leader',
        bio: leader.bio || null,
        photoURL: leader.photoURL || null,
      } : null,
    };
  } catch (error) {
    console.error('Error in getCrewPublicMetadataByHandle:', error);
    // If relation query fails, try without leader info
    try {
      const crew = await prisma.run_crews.findUnique({
        where: { handle: handle.toLowerCase() },
        select: {
          id: true,
          handle: true,
          name: true,
          description: true,
          logo: true,
          icon: true,
          joinCode: true,
          city: true,
          state: true,
          easyMilesPace: true,
          crushingItPace: true,
          purpose: true,
        },
      });

      if (!crew) {
        return null;
      }

      // Return without leader if relation query failed
      return {
        id: crew.id,
        handle: crew.handle,
        name: crew.name,
        description: crew.description,
        logo: crew.logo,
        icon: crew.icon,
        joinCode: crew.joinCode,
        city: crew.city,
        state: crew.state,
        easyMilesPace: crew.easyMilesPace,
        crushingItPace: crew.crushingItPace,
        purpose: crew.purpose,
        leader: null, // Leader unavailable due to query error
      };
    } catch (fallbackError) {
      console.error('Fallback query also failed:', fallbackError);
      throw error; // Re-throw original error
    }
  }
}

/**
 * Generate a handle from crew name
 * Converts to lowercase, removes special chars (letters and numbers only, like Instagram)
 */
function generateHandle(name: string): string {
  // Convert to lowercase, keep only letters and numbers
  let base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]/g, ''); // Remove everything except letters and numbers
  
  // Ensure minimum length
  if (base.length < 3) {
    base = base + 'crew';
  }
  
  return base;
}

function normalizeCrewGraphicFields(input: {
  icon?: string | null;
  logo?: string | null;
}): { icon: string | null; logo: string | null } {
  const icon = input.icon?.trim() || null;
  const logo = input.logo?.trim() || null;
  if (logo) return { icon: null, logo };
  if (icon) return { icon, logo: null };
  return { icon: null, logo: null };
}

export async function createCrew(data: {
  name: string;
  handle?: string; // Optional - auto-generated from name if not provided
  description: string;
  joinCode: string;
  icon?: string | null;
  logo?: string | null;
  athleteId: string;
  city?: string;
  state?: string;
  easyMilesPace?: number;  // Seconds per mile (e.g., 480 for "8:00")
  crushingItPace?: number;  // Seconds per mile (e.g., 420 for "7:00")
  gender?: string;
  ageMin?: number;
  ageMax?: number;
  primaryMeetUpPoint?: string;
  primaryMeetUpAddress?: string;
  primaryMeetUpPlaceId?: string;
  primaryMeetUpLat?: number;
  primaryMeetUpLng?: number;
  purpose?: string[];
  timePreference?: string[];
  typicalRunMiles?: number;
  longRunMilesMin?: number;
  longRunMilesMax?: number;
  trainingForRace?: string;
  trainingForDistance?: string[];
}) {
  // Generate handle if not provided
  let handle = data.handle?.toLowerCase().trim();
  if (!handle) {
    // Generate unique handle - keep trying until we get a unique one
    let attempts = 0;
    const baseHandle = generateHandle(data.name);
    handle = baseHandle;
    
    while (attempts < 20) {
      const existing = await prisma.run_crews.findUnique({
        where: { handle },
      });
      if (!existing) {
        break; // Found unique handle
      }
      // Append number to make unique (no hyphens, like Instagram)
      handle = `${baseHandle}${attempts + 1}`;
      attempts++;
    }
    
    // Final fallback
    if (attempts >= 20) {
      handle = `${baseHandle}${Date.now()}`;
    }
  } else {
    // Validate handle is unique
    const existing = await prisma.run_crews.findUnique({
      where: { handle },
    });
    if (existing) {
      throw new Error(`Handle "${handle}" is already taken`);
    }
  }

  const description = data.description?.trim();
  if (!description) {
    throw new Error('Description is required');
  }

  const joinCode = data.joinCode?.toLowerCase().trim();
  if (!joinCode) {
    throw new Error('Invite code is required');
  }

  const { icon, logo } = normalizeCrewGraphicFields(data);
  if (!icon && !logo) {
    throw new Error('Crew graphic is required — choose an emoji or upload a photo');
  }

  const existingCode = await prisma.run_crews.findFirst({
    where: {
      joinCode: {
        equals: joinCode,
        mode: 'insensitive',
      },
    },
  });
  if (existingCode) {
    throw new Error(`Invite code "${joinCode}" is already taken`);
  }

  // Generate a simple unique ID (cuid-like format)
  function generateId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 15);
    return `c${timestamp}${random}`;
  }

  // Create the crew
  const crew = await prisma.run_crews.create({
    data: {
      id: generateId(),
      name: data.name,
      handle,
      description,
      joinCode,
      icon,
      logo,
      city: data.city,
      state: data.state as any, // Prisma will validate enum
      easyMilesPace: data.easyMilesPace,
      crushingItPace: data.crushingItPace,
      gender: data.gender as any, // Prisma will validate enum
      ageMin: data.ageMin,
      ageMax: data.ageMax,
      primaryMeetUpPoint: data.primaryMeetUpPoint,
      primaryMeetUpAddress: data.primaryMeetUpAddress,
      primaryMeetUpPlaceId: data.primaryMeetUpPlaceId,
      primaryMeetUpLat: data.primaryMeetUpLat,
      primaryMeetUpLng: data.primaryMeetUpLng,
      purpose: data.purpose as any || [],
      timePreference: data.timePreference as any || [],
      typicalRunMiles: data.typicalRunMiles,
      longRunMilesMin: data.longRunMilesMin,
      longRunMilesMax: data.longRunMilesMax,
      trainingForRace: data.trainingForRace || null,
      trainingForDistance: data.trainingForDistance as any || [],
      updatedAt: new Date(),
    },
  });

  // Create membership with admin role
  await prisma.run_crew_memberships.create({
    data: {
      id: generateId(),
      runCrewId: crew.id,
      athleteId: data.athleteId,
      role: 'admin',
      updatedAt: new Date(),
    },
  });

  return crew;
}

export async function joinCrew(joinCode: string, athleteId: string) {
  const normalized = joinCode.toLowerCase().trim();
  const crew = await prisma.run_crews.findFirst({
    where: {
      joinCode: {
        equals: normalized,
        mode: 'insensitive',
      },
    },
  });

  if (!crew) {
    throw new Error('Crew not found');
  }

  // Check if already a member
  const existingMembership = await prisma.run_crew_memberships.findUnique({
    where: {
      runCrewId_athleteId: {
        runCrewId: crew.id,
        athleteId,
      },
    },
  });

  if (existingMembership) {
    return crew;
  }

  // Generate a simple unique ID (cuid-like format)
  function generateMembershipId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 15);
    return `c${timestamp}${random}`;
  }

  // Create membership with member role
  await prisma.run_crew_memberships.create({
    data: {
      id: generateMembershipId(),
      runCrewId: crew.id,
      athleteId,
      role: 'member',
      updatedAt: new Date(),
    },
  });

  return crew;
}

/**
 * Get discoverable runcrews - public listing for discovery page
 * Returns non-archived crews with public metadata and member counts
 */
export async function getDiscoverableRunCrews(options?: {
  limit?: number;
  search?: string; // Search by name only
  city?: string;
  state?: string;
  purpose?: string[];
  trainingForRace?: string; // race ID to filter by specific race
  raceTrainingGroups?: boolean; // true = only crews training for a race (trainingForRace IS NOT NULL)
  raceCity?: string; // Filter by race city (for race filtering)
  raceState?: string; // Filter by race state (for race filtering)
}) {
  const searchRaw = options?.search?.trim() ?? '';
  if (!searchRaw) {
    return [];
  }

  const normalizedSearch = normalizeCrewLookupText(searchRaw);
  if (normalizedSearch.length < MIN_CREW_LOOKUP_LENGTH) {
    return [];
  }

  const limit = options?.limit || 50;

  // Build where clause with optional filters
  const where: any = {
    archivedAt: null, // Only show active crews
  };

  // Search - name only
  if (options?.search) {
    where.name = {
      contains: options.search,
      mode: 'insensitive',
    };
  }

  if (options?.city) {
    where.city = {
      contains: options.city,
      mode: 'insensitive',
    };
  }

  if (options?.state) {
    where.state = options.state;
  }

  if (options?.purpose && options.purpose.length > 0) {
    where.purpose = {
      hasSome: options.purpose,
    };
  }

  // Training for Race filter (race ID)
  if (options?.trainingForRace) {
    where.trainingForRace = options.trainingForRace;
  }

  // Race Training Groups filter (has any race)
  if (options?.raceTrainingGroups === true) {
    where.trainingForRace = { not: null };
  }

  // Race filtering - filter by race ID (from race name selection) and/or race location
  if (options?.trainingForRace || options?.raceState || options?.raceCity) {
    where.trainingForRace = { not: null }; // Must have a race
    
    // If specific race ID is provided, filter by it
    if (options.trainingForRace) {
      where.trainingForRace = options.trainingForRace;
    }
    
    // If race location filters are provided, filter by race location
    if (options?.raceState || options?.raceCity) {
      const raceLocationFilter: any = {};
      if (options.raceState) {
        raceLocationFilter.state = options.raceState;
      }
      if (options.raceCity) {
        raceLocationFilter.city = {
          contains: options.raceCity,
          mode: 'insensitive',
        };
      }
      
      // Combine with race ID filter if present
      if (options.trainingForRace) {
        where.race_registry = {
          id: options.trainingForRace,
          ...raceLocationFilter,
        };
      } else {
        where.race_registry = raceLocationFilter;
      }
    }
  }

  // Get non-archived crews with member counts and race data
  const crews = await prisma.run_crews.findMany({
    where,
    select: {
      id: true,
      handle: true,
      name: true,
      description: true,
      logo: true,
      icon: true,
      city: true,
      state: true,
      easyMilesPace: true,
      crushingItPace: true,
      gender: true,
      ageMin: true,
      ageMax: true,
      primaryMeetUpPoint: true,
      primaryMeetUpAddress: true,
      purpose: true,
      timePreference: true,
      typicalRunMiles: true,
      trainingForRace: true,
      race_registry: {
        select: {
          id: true,
          name: true,
          distanceLabel: true,
          distanceMeters: true,
          raceDate: true,
          city: true,
          state: true,
          country: true,
        },
      },
      // Include leader via memberships (run_crew_managers is deprecated)
      run_crew_memberships: {
        where: { role: 'admin' },
        take: 1, // Only need first admin
        select: {
          Athlete: {
            select: {
              firstName: true,
              lastName: true,
              bio: true,
              photoURL: true,
            },
          },
        },
      },
      createdAt: true,
      _count: {
        select: {
          run_crew_memberships: true, // Get member count
        },
      },
    },
    orderBy: [
      { createdAt: 'desc' }, // Most recent first
    ],
    take: limit,
  });

  // Format response with public-safe data
  // Convert pace from seconds to MM:SS format for display
  const normalizedMatches = crews.filter((crew) => {
    const normalizedName = normalizeCrewLookupText(crew.name);
    const normalizedHandle = normalizeCrewLookupText(crew.handle ?? '');
    return (
      normalizedName.includes(normalizedSearch) ||
      normalizedHandle.includes(normalizedSearch) ||
      normalizedName === normalizedSearch ||
      normalizedHandle === normalizedSearch
    );
  });

  return normalizedMatches.map((crew) => {
    const easyPaceFormatted = secondsToPace(crew.easyMilesPace);
    const crushingPaceFormatted = secondsToPace(crew.crushingItPace);
    
    // Extract leader from memberships (run_crew_managers is deprecated)
    const adminMembership = crew.run_crew_memberships?.[0];
    const leaderAthlete = adminMembership?.Athlete || null;
    const leader = leaderAthlete ? {
      name: `${leaderAthlete.firstName || ''} ${leaderAthlete.lastName || ''}`.trim() || 'RunCrew Leader',
      bio: leaderAthlete.bio || null,
      photoURL: leaderAthlete.photoURL || null,
    } : null;
    
    return {
      id: crew.id,
      handle: crew.handle,
      name: crew.name,
      description: crew.description,
      logo: crew.logo,
      icon: crew.icon,
      city: crew.city,
      state: crew.state,
      easyMilesPace: easyPaceFormatted,  // Convert to MM:SS for display
      crushingItPace: crushingPaceFormatted,  // Convert to MM:SS for display
      paceRange: easyPaceFormatted && crushingPaceFormatted
        ? `Easy: ${easyPaceFormatted} | Tempo: ${crushingPaceFormatted}`
        : easyPaceFormatted || crushingPaceFormatted
        ? `${easyPaceFormatted || crushingPaceFormatted} min/mile`
        : null,
      gender: crew.gender,
      ageRange: crew.ageMin && crew.ageMax
        ? `${crew.ageMin}-${crew.ageMax}`
        : crew.ageMin
        ? `${crew.ageMin}+`
        : crew.ageMax
        ? `Up to ${crew.ageMax}`
        : null,
      primaryMeetUpPoint: crew.primaryMeetUpPoint,
      primaryMeetUpAddress: crew.primaryMeetUpAddress,
      purpose: crew.purpose,
      timePreference: crew.timePreference,
      typicalRunMiles: crew.typicalRunMiles,
      trainingForRace: crew.trainingForRace,
      race: crew.race_registry ? {
        id: crew.race_registry.id,
        name: crew.race_registry.name,
        distanceLabel: crew.race_registry.distanceLabel,
        distanceMeters: crew.race_registry.distanceMeters,
        raceDate: crew.race_registry.raceDate,
        city: crew.race_registry.city,
        state: crew.race_registry.state,
        country: crew.race_registry.country,
      } : null,
      leader: leader,
      memberCount: crew._count.run_crew_memberships,
      createdAt: crew.createdAt,
    };
  });
}

export async function getCrewById(runCrewId: string) {
  const crew = await prisma.run_crews.findUnique({
    where: { id: runCrewId },
    include: {
      run_crew_memberships: {
        include: {
          Athlete: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
              city: true,
              state: true,
            },
          },
        },
      },
      run_crew_messages: {
        take: 50,
        orderBy: { createdAt: 'desc' },
        include: {
          Athlete: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
            },
          },
        },
      },
      run_crew_announcements: {
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          Athlete: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
            },
          },
        },
      },
      city_runs: {
        orderBy: { runDay: 'asc' },
        include: {
          Athlete: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
            },
          },
        },
      },
    },
  });

  if (!crew) {
    return null;
  }

  return normalizeCrewResponse(crew);
}

/**
 * Hydrate crew with full box structure - returns comprehensive crew data
 * This is the main function used by API routes to fetch crew data
 */
export async function hydrateCrew(runCrewId: string) {
  const crew = await prisma.run_crews.findUnique({
    where: { id: runCrewId },
    select: {
      id: true,
      handle: true,
      name: true,
      description: true,
      joinCode: true,
      logo: true,
      icon: true,
      city: true,
      state: true,
      archivedAt: true,
      messageTopics: true,
      run_crew_announcements: {
        where: {
          archivedAt: null, // Only fetch active announcements
        },
        include: {
          Athlete: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 1, // Only fetch the latest active announcement
      },
      city_runs: {
        include: {
          Athlete: {
        select: {
          id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
            },
          },
          city_run_rsvps: {
            select: {
              id: true,
              status: true,
              athleteId: true,
              Athlete: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  photoURL: true,
                },
              },
            },
          },
        },
        orderBy: {
          runDay: 'asc',
        },
      },
      run_crew_memberships: {
        include: {
          Athlete: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
              gofastHandle: true,
              bio: true,
            },
          },
        },
      },
      run_crew_messages: {
        take: 50,
        orderBy: {
          createdAt: 'desc',
        },
        include: {
          Athlete: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoURL: true,
              gofastHandle: true,
            },
          },
        },
      },
    },
  });

  if (!crew) {
    return null;
  }

  // Parse messageTopics (stored as JSON)
  let messageTopics: string[] = ['#general', '#runs', '#training tips', '#myvictories', '#social'];
  if (crew.messageTopics) {
    try {
      if (typeof crew.messageTopics === 'string') {
        messageTopics = JSON.parse(crew.messageTopics);
      } else if (Array.isArray(crew.messageTopics)) {
        // Type assertion for Prisma Json type
        messageTopics = crew.messageTopics as string[];
      }
    } catch (err) {
      console.warn('Failed to parse messageTopics, using defaults');
    }
  }

  // Build box structure
  return {
    runCrewBaseInfo: {
      runCrewId: crew.id,
      handle: crew.handle,
      name: crew.name,
      description: crew.description,
      joinCode: crew.joinCode,
      logo: crew.logo,
      icon: crew.icon,
      city: crew.city,
      state: crew.state,
      messageTopics,
      archivedAt: crew.archivedAt,
    },
    membershipsBox: {
      memberships: crew.run_crew_memberships.map((m: any) => ({
        id: m.id,
        athleteId: m.athleteId,
        runCrewId: m.runCrewId,
        role: m.role,
        joinedAt: m.joinedAt,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
        athlete: m.Athlete, // Normalize to lowercase
      })),
    },
    messagesBox: {
      messages: crew.run_crew_messages.map((m: any) => ({
        id: m.id,
        runCrewId: m.runCrewId,
        athleteId: m.athleteId,
        content: m.content,
        topic: m.topic,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
        athlete: m.Athlete, // Normalize to lowercase
      })),
    },
    announcementsBox: {
      announcements: crew.run_crew_announcements.map((a: any) => ({
        id: a.id,
        runCrewId: a.runCrewId,
        athleteId: a.athleteId,
        title: a.title,
        content: a.content,
        archivedAt: a.archivedAt,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
        athlete: a.Athlete, // Normalize to lowercase
      })),
    },
    runsBox: {
      runs: crew.city_runs.map((r: any) => ({
        id: r.id,
        title: r.title,
        runDay: r.runDay,
        timezone: r.timezone,
        startTimeHour: r.startTimeHour,
        startTimeMinute: r.startTimeMinute,
        startTimePeriod: r.startTimePeriod,
        meetUpPoint: r.meetUpPoint,
        meetUpStreetAddress: r.meetUpStreetAddress,
        meetUpPlaceId: r.meetUpPlaceId,
        meetUpLat: r.meetUpLat,
        meetUpLng: r.meetUpLng,
        totalMiles: r.totalMiles,
        pace: r.pace,
        stravaMapUrl: r.stravaMapUrl,
        description: r.description,
        createdAt: r.createdAt,
        athlete: r.Athlete ? {
          id: r.Athlete.id,
          firstName: r.Athlete.firstName,
          lastName: r.Athlete.lastName,
          photoURL: r.Athlete.photoURL,
        } : null,
        rsvps: r.city_run_rsvps ? r.city_run_rsvps.map((rsvp: any) => ({
          id: rsvp.id,
          status: rsvp.status,
          athleteId: rsvp.athleteId,
          athlete: rsvp.Athlete, // Normalize to lowercase
        })) : [],
      })),
    },
  };
}

/**
 * Get public crew metadata - returns only safe, public information
 * No memberships, messages, or sensitive data
 */
export async function getCrewPublicMetadata(runCrewId: string) {
  const crew = await prisma.run_crews.findUnique({
    where: { id: runCrewId },
    select: {
      id: true,
      handle: true,
      name: true,
      description: true,
      logo: true,
      icon: true,
      joinCode: true,
      // Exclude: memberships, messages, announcements, runs, managers, etc.
    },
  });

  if (!crew) {
    return null;
  }

  // Return only public fields
  return {
    id: crew.id,
    handle: crew.handle,
    name: crew.name,
    description: crew.description,
    logo: crew.logo,
    icon: crew.icon,
    joinCode: crew.joinCode, // Include for manual join fallback
  };
}

/**
 * Join crew by crewId (instead of joinCode)
 * This is the new InviteLink flow
 */
export async function joinCrewById(runCrewId: string, athleteId: string) {
  // Find crew by id
  const crew = await prisma.run_crews.findUnique({
    where: { id: runCrewId },
  });

  if (!crew) {
    throw new Error('Crew not found');
  }

  // Check if already a member
  const existingMembership = await prisma.run_crew_memberships.findUnique({
    where: {
      runCrewId_athleteId: {
        runCrewId: crew.id,
        athleteId,
      },
    },
  });

  if (existingMembership) {
    return crew;
  }

  // Generate a simple unique ID (cuid-like format)
  function generateMembershipId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 15);
    return `c${timestamp}${random}`;
  }

  // Create membership with member role
  await prisma.run_crew_memberships.create({
    data: {
      id: generateMembershipId(),
      runCrewId: crew.id,
      athleteId,
      role: 'member',
      updatedAt: new Date(),
    },
  });

  return crew;
}

/**
 * Create a new run for a RunCrew
 * Uses athleteId from authenticated user (from localStorage)
 */
export async function createRun(data: {
  runCrewId: string;
  athleteId: string; // From authenticated user (localStorage)
  title: string;
  runDay: string;
  timezone: string;
  startTimeHour?: number | null;
  startTimeMinute?: number | null;
  startTimePeriod?: string | null;
  meetUpPoint?: string | null;
  meetUpStreetAddress?: string | null;
  meetUpPlaceId?: string | null;
  meetUpLat?: number | null;
  meetUpLng?: number | null;
  totalMiles?: number | null;
  pace?: string | null;
  stravaMapUrl?: string | null;
  description?: string | null;
}) {
  if (!isDateKey(data.runDay) || !isValidIanaTimezone(data.timezone)) {
    throw new Error('runDay and canonical IANA timezone are required');
  }
  // Get RunCrew to extract city for citySlug
  const crew = await prisma.run_crews.findUnique({
    where: { id: data.runCrewId },
    select: { city: true },
  });

  if (!crew) {
    throw new Error('RunCrew not found');
  }

  // Generate citySlug from RunCrew's city
  const citySlug = crew.city
    ? crew.city
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
    : "unknown"; // Fallback if no city

  // Generate a simple unique ID (cuid-like format)
  function generateRunId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 15);
    return `c${timestamp}${random}`;
  }

    const run = await prisma.city_runs.create({
    data: {
      id: generateRunId(),
      citySlug,
      regionSlug: inferRegionSlugFromCitySlug(citySlug),
      runCrewId: data.runCrewId,
      athleteGeneratedId: data.athleteId,
      cityRunType: 'RUN_CREW' as const,
      title: data.title,
      workflowStatus: 'DEVELOP',
      runDay: data.runDay,
      timezone: data.timezone,
      startTimeHour: data.startTimeHour ?? null,
      startTimeMinute: data.startTimeMinute ?? null,
      startTimePeriod: data.startTimePeriod ?? null,
      meetUpPoint: data.meetUpPoint ?? '',
      meetUpStreetAddress: data.meetUpStreetAddress ?? null,
      meetUpPlaceId: data.meetUpPlaceId ?? null,
      meetUpLat: data.meetUpLat ?? null,
      meetUpLng: data.meetUpLng ?? null,
      totalMiles: data.totalMiles ?? null,
      pace: data.pace ?? null,
      stravaMapUrl: data.stravaMapUrl ?? null,
      description: data.description ?? null,
      updatedAt: new Date(),
    },
  });

  // Auto-RSVP the creator (admin/manager) as "going"
  try {
    await rsvpToRun({
      runId: run.id,
      athleteId: data.athleteId,
      status: 'going',
    });
  } catch (err) {
    // Log but don't fail run creation if RSVP fails
    console.error('Failed to auto-RSVP creator to run:', err);
  }

  return run;
}

/**
 * Post a message to a RunCrew
 */
export async function postMessage(data: {
  runCrewId: string;
  athleteId: string;
  content: string;
  topic?: string;
}) {
  // Archive existing active announcements when a new one is posted
  if (data.topic === '#announcement') {
    await prisma.run_crew_announcements.updateMany({
      where: {
        runCrewId: data.runCrewId,
        archivedAt: null,
      },
      data: {
        archivedAt: new Date(),
      },
    });
  }

  // Generate a simple unique ID (cuid-like format)
  function generateMessageId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 15);
    return `c${timestamp}${random}`;
  }

  const message = await prisma.run_crew_messages.create({
    data: {
      id: generateMessageId(),
      runCrewId: data.runCrewId,
      athleteId: data.athleteId,
      content: data.content,
      topic: data.topic || '#general',
      updatedAt: new Date(),
    },
    include: {
      Athlete: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          photoURL: true,
          gofastHandle: true,
        },
      },
    },
  });

  return message;
}

/**
 * Post an announcement to a RunCrew
 * Archives existing active announcements when a new one is posted
 */
export async function postAnnouncement(data: {
  runCrewId: string;
  authorId: string;
  title: string;
  content: string;
}) {
  // Archive existing active announcements
  await prisma.run_crew_announcements.updateMany({
    where: {
      runCrewId: data.runCrewId,
      archivedAt: null,
    },
    data: {
      archivedAt: new Date(),
    },
  });

  // Generate a simple unique ID (cuid-like format)
  function generateAnnouncementId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 15);
    return `c${timestamp}${random}`;
  }

  const announcement = await prisma.run_crew_announcements.create({
    data: {
      id: generateAnnouncementId(),
      runCrewId: data.runCrewId,
      authorId: data.authorId, // Schema uses authorId, not athleteId
      title: data.title,
      content: data.content,
      updatedAt: new Date(),
    },
    include: {
      Athlete: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          photoURL: true,
        },
      },
    },
  });

  void notifyCrewAnnouncementMembers({
    runCrewId: data.runCrewId,
    authorId: data.authorId,
    announcementId: announcement.id,
    title: data.title,
    content: data.content,
  }).catch((err) => {
    console.error('crew announcement push:', err);
  });

  return announcement;
}

async function notifyCrewAnnouncementMembers(params: {
  runCrewId: string;
  authorId: string;
  announcementId: string;
  title: string;
  content: string;
}) {
  const crew = await prisma.run_crews.findUnique({
    where: { id: params.runCrewId },
    select: { name: true },
  });
  if (!crew) return;

  const members = await prisma.run_crew_memberships.findMany({
    where: {
      runCrewId: params.runCrewId,
      athleteId: { not: params.authorId },
    },
    select: { athleteId: true },
  });

  const body =
    params.content.trim().length > 120
      ? `${params.content.trim().slice(0, 117)}...`
      : params.content.trim();

  await Promise.all(
    members.map((member) =>
      sendAppNotification({
        athleteId: member.athleteId,
        templateKey: 'crew.announcement',
        objectType: 'run_crew_announcement',
        objectId: params.announcementId,
        deeplink: `/crew/${params.runCrewId}`,
        payload: {
          runCrewId: params.runCrewId,
          announcementId: params.announcementId,
          screen: 'crew',
        },
        facts: {
          crewName: crew.name,
          announcementTitle: params.title,
          excerpt: body,
        },
      })
    )
  );
}

/** Ambassador credit per qualified run: RSVP going + at least one photo */
const AMBASSADOR_CREDIT_CENTS = 1000; // $10

/**
 * RSVP to a run.
 * If athlete is AMBASSADOR, status is "going", and rsvpPhotoUrls has ≥1 photo, creates one ambassador credit ($10).
 */
export async function rsvpToRun(data: {
  runId: string;
  athleteId: string;
  status: 'going' | 'not-going';
  rsvpPhotoUrls?: string[] | null;
}) {
  function generateRsvpId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 15);
    return `c${timestamp}${random}`;
  }

  const photoUrls = Array.isArray(data.rsvpPhotoUrls)
    ? data.rsvpPhotoUrls.filter((u): u is string => typeof u === 'string')
    : undefined;
  
  const updateData: Record<string, unknown> = { status: data.status };
  if (photoUrls !== undefined) {
    updateData.rsvpPhotoUrls = photoUrls.length > 0 ? photoUrls : Prisma.JsonNull;
  }

  const rsvp = await prisma.city_run_rsvps.upsert({
    where: {
      runId_athleteId: {
        runId: data.runId,
        athleteId: data.athleteId,
      },
    },
    update: updateData,
    create: {
      id: generateRsvpId(),
      runId: data.runId,
      athleteId: data.athleteId,
      status: data.status,
      ...(photoUrls && photoUrls.length > 0 ? { rsvpPhotoUrls: photoUrls } : {}),
    },
    include: {
      Athlete: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          photoURL: true,
          role: true,
        },
      },
    },
  });

  // Ambassador credit: going + ≥1 photo = $10 (one credit per RSVP, idempotent)
  const qualifies =
    rsvp.status === 'going' &&
    rsvp.Athlete?.role === 'AMBASSADOR' &&
    (Array.isArray(rsvp.rsvpPhotoUrls) ? rsvp.rsvpPhotoUrls.length >= 1 : false);

  if (qualifies) {
    await prisma.ambassador_credits.upsert({
      where: { cityRunRsvpId: rsvp.id },
      create: {
        athleteId: data.athleteId,
        cityRunRsvpId: rsvp.id,
        amountCents: AMBASSADOR_CREDIT_CENTS,
      },
      update: {},
    });
  }

  return rsvp;
}

/**
 * Stub — run crew events are not implemented; kept for call-site compatibility.
 */
export async function createEvent(_data: unknown) {
  // Legacy events API stub — not implemented in this app
  throw new Error('Run crew events are not supported');
}
