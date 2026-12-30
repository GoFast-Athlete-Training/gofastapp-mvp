export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebaseAdmin';
import { prisma } from '@/lib/prisma';
import { getAthleteById } from '@/lib/domain-athlete';
import { formatCompanyUser } from '@/lib/format-company-user';
import { parseAthleteAcquisitionOrigin } from '@/lib/parse-acquisition-origin';
import type { AthleteAcquisitionOrigin } from '@prisma/client';

// CORS headers for GoFastCompany HQ
const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://gofasthq.gofastcrushgoals.com',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

// Handle OPTIONS preflight request
export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

/**
 * GET /api/company/users/[id]
 * 
 * Returns a specific athlete/user by ID for company admin management.
 * Called by GoFastCompany HQ for user details.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ 
        success: false,
        error: 'Missing user id' 
      }, { status: 400 });
    }

    // Verify Firebase token
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ 
        success: false,
        error: 'Unauthorized' 
      }, { status: 401 });
    }

    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(authHeader.substring(7));
    } catch (err: any) {
      console.error('❌ COMPANY USERS GET: Token verification failed:', err?.message);
      return NextResponse.json(
        { 
          success: false,
          error: 'Invalid token' 
        },
        { status: 401, headers: corsHeaders }
      );
    }

    // Fetch athlete
    const athlete = await getAthleteById(id);

    if (!athlete) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404, headers: corsHeaders }
      );
    }

    const formattedAthlete = formatCompanyUser({
      id: athlete.id,
      firebaseId: athlete.firebaseId,
      email: athlete.email,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      gofastHandle: athlete.gofastHandle,
      birthday: athlete.birthday,
      gender: athlete.gender,
      city: athlete.city,
      state: athlete.state,
      primarySport: athlete.primarySport,
      photoURL: athlete.photoURL,
      bio: athlete.bio,
      instagram: athlete.instagram,
      createdAt: athlete.createdAt,
      updatedAt: athlete.updatedAt,
      lastSeenAt: (athlete as { lastSeenAt?: Date | null }).lastSeenAt ?? null,
      garmin_access_token: athlete.garmin_access_token,
      garmin_user_id: athlete.garmin_user_id,
      garmin_connected_at: athlete.garmin_connected_at,
      garmin_last_sync_at: athlete.garmin_last_sync_at,
      acquisitionOrigin: (athlete as { acquisitionOrigin?: AthleteAcquisitionOrigin })
        .acquisitionOrigin,
    });

    return NextResponse.json(
      {
        success: true,
        athlete: formattedAthlete,
        data: formattedAthlete, // Support both formats
      },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    console.error('❌ COMPANY USERS GET: Error:', err);
    return NextResponse.json(
      { 
        success: false,
        error: 'Server error',
        details: err?.message 
      },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * PATCH /api/company/users/[id]
 * App Management / Company staff — scalar ops fields (e.g. acquisitionOrigin).
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json(
        { success: false, error: 'Missing user id' },
        { status: 400, headers: corsHeaders }
      );
    }

    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401, headers: corsHeaders }
      );
    }

    try {
      await adminAuth.verifyIdToken(authHeader.substring(7));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Invalid token';
      console.error('❌ COMPANY USERS PATCH: Token verification failed:', message);
      return NextResponse.json(
        { success: false, error: 'Invalid token' },
        { status: 401, headers: corsHeaders }
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON' },
        { status: 400, headers: corsHeaders }
      );
    }

    const origin = parseAthleteAcquisitionOrigin(body.acquisitionOrigin);
    if (!origin) {
      return NextResponse.json(
        { success: false, error: 'acquisitionOrigin must be ORGANIC or WAS_PROSPECTED' },
        { status: 400, headers: corsHeaders }
      );
    }

    const athlete = await prisma.athlete.update({
      where: { id },
      data: { acquisitionOrigin: origin },
      select: {
        id: true,
        firebaseId: true,
        email: true,
        firstName: true,
        lastName: true,
        gofastHandle: true,
        birthday: true,
        gender: true,
        city: true,
        state: true,
        primarySport: true,
        photoURL: true,
        bio: true,
        instagram: true,
        createdAt: true,
        updatedAt: true,
        garmin_access_token: true,
        garmin_user_id: true,
        garmin_connected_at: true,
        garmin_last_sync_at: true,
        acquisitionOrigin: true,
      },
    });

    const formattedAthlete = formatCompanyUser(athlete);

    return NextResponse.json(
      { success: true, athlete: formattedAthlete },
      { headers: corsHeaders }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Server error';
    console.error('❌ COMPANY USERS PATCH: Error:', err);
    return NextResponse.json(
      { success: false, error: 'Server error', details: message },
      { status: 500, headers: corsHeaders }
    );
  }
}

/**
 * DELETE /api/company/users/[id]
 * 
 * Deletes a specific athlete/user by ID.
 * Called by GoFastCompany HQ for user management.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
      if (!id) {
        return NextResponse.json(
          { 
            success: false,
            error: 'Missing user id' 
          },
          { status: 400, headers: corsHeaders }
        );
      }

      // Verify Firebase token
      const authHeader = request.headers.get('authorization');
      if (!authHeader?.startsWith('Bearer ')) {
        return NextResponse.json(
          { 
            success: false,
            error: 'Unauthorized' 
          },
          { status: 401, headers: corsHeaders }
        );
      }

      let decodedToken;
      try {
        decodedToken = await adminAuth.verifyIdToken(authHeader.substring(7));
      } catch (err: any) {
        console.error('❌ COMPANY USERS DELETE: Token verification failed:', err?.message);
        return NextResponse.json(
          { 
            success: false,
            error: 'Invalid token' 
          },
          { status: 401, headers: corsHeaders }
        );
      }

      // Check if athlete exists
      const athlete = await getAthleteById(id);
      if (!athlete) {
        return NextResponse.json(
          { 
            success: false,
            error: 'User not found' 
          },
          { status: 404, headers: corsHeaders }
        );
      }

    // Delete athlete (cascade will handle related records)
    await prisma.athlete.delete({
      where: { id },
    });

    return NextResponse.json(
      {
        success: true,
        message: 'User deleted successfully',
        data: {
          athleteId: athlete.id,
          email: athlete.email,
        },
        deletedData: {
          athleteId: athlete.id,
          email: athlete.email,
        },
      },
      { headers: corsHeaders }
    );
  } catch (err: any) {
    console.error('❌ COMPANY USERS DELETE: Error:', err);
    return NextResponse.json(
      { 
        success: false,
        error: 'Server error',
        details: err?.message 
      },
      { status: 500, headers: corsHeaders }
    );
  }
}

