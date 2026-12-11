import { prisma } from '@/lib/prisma';
import {
  isExternallyContactableEmail,
  sanitizeContactEmailForStorage,
} from '@/lib/athlete-contact-email';
import {
  generateCoachLinkOtpCode,
  generateCoachLinkOpaqueToken,
  hashCoachLinkOtpCode,
  hashCoachLinkSecret,
  verifyCoachLinkOtpHash,
} from '@/lib/coach/coach-link-code-generator';
import { sendCoachLinkCodeEmail } from '@/lib/email/send-coach-link-code';
import { maskContactEmail } from '@/lib/coach/mask-contact-email';
import { publishProductEvent } from '@/lib/publish-product-event';

const CHALLENGE_TTL_MS = 15 * 60 * 1000;
const LINK_TOKEN_TTL_MS = 10 * 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 8;
const MAX_START_PER_HOUR = 12;

const startCounts = new Map<string, { count: number; windowStart: number }>();

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  return digits;
}

function lookupKeyHash(channel: 'email' | 'phone_lookup', key: string): string {
  return hashCoachLinkSecret(`${channel}:${key}`);
}

export type LinkConfirmPreview = {
  displayName: string;
  gofastHandle: string | null;
  maskedEmail: string;
};

export function buildConfirmPreview(athlete: {
  firstName: string | null;
  lastName: string | null;
  gofastHandle: string | null;
  email: string | null;
}): LinkConfirmPreview {
  const first = athlete.firstName?.trim() || '';
  const lastInitial = athlete.lastName?.trim()?.charAt(0);
  const displayName =
    first && lastInitial
      ? `${first} ${lastInitial}.`
      : first || (athlete.gofastHandle ? `@${athlete.gofastHandle}` : 'GoFast athlete');
  const email = athlete.email?.trim() || '';
  return {
    displayName,
    gofastHandle: athlete.gofastHandle?.trim() || null,
    maskedEmail: email ? maskContactEmail(email) : '***',
  };
}

async function resolveAthleteByEmailOrPhone(input: {
  email?: string;
  phone?: string;
}): Promise<{ athleteId: string; email: string } | null> {
  if (input.email?.trim()) {
    const email = normalizeEmail(input.email);
    const row = await prisma.athlete.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, email: true },
    });
    if (!row?.email) return null;
    return { athleteId: row.id, email: row.email };
  }
  if (input.phone?.trim()) {
    const digits = normalizePhoneDigits(input.phone);
    if (digits.length < 10) return null;
    const row = await prisma.athlete.findFirst({
      where: {
        OR: [
          { phoneNumber: { contains: digits.slice(-10) } },
          { phoneNumber: digits },
          { phoneNumber: `+1${digits}` },
        ],
      },
      select: { id: true, email: true, phoneNumber: true },
    });
    if (!row?.email) return null;
    return { athleteId: row.id, email: row.email };
  }
  return null;
}

function checkStartRateLimit(coachFirebaseUid: string): boolean {
  const now = Date.now();
  const entry = startCounts.get(coachFirebaseUid);
  if (!entry || now - entry.windowStart > 60 * 60 * 1000) {
    startCounts.set(coachFirebaseUid, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= MAX_START_PER_HOUR) return false;
  entry.count += 1;
  return true;
}

export async function startCoachPlatformLink(input: {
  coachFirebaseUid: string;
  email?: string;
  phone?: string;
}): Promise<
  | { ok: true; maskedEmail?: string }
  | { ok: false; status: number; error: string }
> {
  if (!input.email?.trim() && !input.phone?.trim()) {
    return { ok: false, status: 400, error: 'email or phone required' };
  }
  if (!checkStartRateLimit(input.coachFirebaseUid)) {
    return { ok: false, status: 429, error: 'Too many attempts. Try again later.' };
  }

  const resolved = await resolveAthleteByEmailOrPhone({
    email: input.email,
    phone: input.phone,
  });

  if (!resolved) {
    return { ok: true };
  }

  const contactEmail = sanitizeContactEmailForStorage(resolved.email);
  if (!contactEmail || !isExternallyContactableEmail(contactEmail)) {
    return {
      ok: false,
      status: 400,
      error:
        'This account needs a contactable email in the GoFast athlete app before you can link (Apple Hide My Email cannot receive codes).',
    };
  }

  const channel = input.email?.trim() ? 'email' : 'phone_lookup';
  const lookupKey = input.email?.trim()
    ? normalizeEmail(input.email)
    : normalizePhoneDigits(input.phone!);

  const code = generateCoachLinkOtpCode();
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
  const masked = maskContactEmail(contactEmail);

  publishProductEvent('coach.athlete.link.findmatch', {
    athleteId: resolved.athleteId,
    email: contactEmail,
    channel,
    maskedEmail: masked,
    coachFirebaseUid: input.coachFirebaseUid,
  });

  await prisma.coach_platform_link_challenges.create({
    data: {
      athleteId: resolved.athleteId,
      coachFirebaseUid: input.coachFirebaseUid,
      channel,
      lookupKeyHash: lookupKeyHash(channel as 'email' | 'phone_lookup', lookupKey),
      codeHash: hashCoachLinkOtpCode(code),
      maskedDestination: masked,
      expiresAt,
    },
  });

  try {
    await sendCoachLinkCodeEmail(contactEmail, code);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not send email';
    return { ok: false, status: 503, error: msg };
  }

  return { ok: true, maskedEmail: masked };
}

async function findActiveChallenge(input: {
  coachFirebaseUid: string;
  email?: string;
  phone?: string;
  linkToken?: string;
}) {
  if (input.linkToken?.trim()) {
    const tokenHash = hashCoachLinkSecret(input.linkToken.trim());
    return prisma.coach_platform_link_challenges.findFirst({
      where: {
        coachFirebaseUid: input.coachFirebaseUid,
        linkTokenHash: tokenHash,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        athlete: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            gofastHandle: true,
            email: true,
            firebaseId: true,
            photoURL: true,
          },
        },
      },
    });
  }

  if (!input.email?.trim() && !input.phone?.trim()) return null;
  const channel = input.email?.trim() ? 'email' : 'phone_lookup';
  const lookupKey = input.email?.trim()
    ? normalizeEmail(input.email)
    : normalizePhoneDigits(input.phone!);
  const keyHash = lookupKeyHash(channel as 'email' | 'phone_lookup', lookupKey);

  return prisma.coach_platform_link_challenges.findFirst({
    where: {
      coachFirebaseUid: input.coachFirebaseUid,
      lookupKeyHash: keyHash,
      consumedAt: null,
      verifiedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
    include: {
      athlete: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          gofastHandle: true,
          email: true,
          firebaseId: true,
          photoURL: true,
        },
      },
    },
  });
}

export async function verifyCoachPlatformLinkCode(input: {
  coachFirebaseUid: string;
  email?: string;
  phone?: string;
  code: string;
}): Promise<
  | { ok: true; linkToken: string; confirmPreview: LinkConfirmPreview }
  | { ok: false; status: number; error: string }
> {
  const challenge = await findActiveChallenge({
    coachFirebaseUid: input.coachFirebaseUid,
    email: input.email,
    phone: input.phone,
  });
  if (!challenge?.codeHash || !challenge.athlete) {
    return { ok: false, status: 400, error: 'Invalid or expired code' };
  }

  if (challenge.verifyAttempts >= MAX_VERIFY_ATTEMPTS) {
    return { ok: false, status: 429, error: 'Too many code attempts' };
  }

  if (!verifyCoachLinkOtpHash(challenge.codeHash, input.code)) {
    await prisma.coach_platform_link_challenges.update({
      where: { id: challenge.id },
      data: { verifyAttempts: { increment: 1 } },
    });
    return { ok: false, status: 400, error: 'Invalid or expired code' };
  }

  const linkToken = generateCoachLinkOpaqueToken();
  const tokenExpires = new Date(Date.now() + LINK_TOKEN_TTL_MS);

  await prisma.coach_platform_link_challenges.update({
    where: { id: challenge.id },
    data: {
      verifiedAt: new Date(),
      linkTokenHash: hashCoachLinkSecret(linkToken),
      expiresAt: tokenExpires,
      codeHash: null,
    },
  });

  return {
    ok: true,
    linkToken,
    confirmPreview: buildConfirmPreview(challenge.athlete),
  };
}

export async function confirmCoachPlatformLink(input: {
  coachFirebaseUid: string;
  linkToken: string;
}): Promise<
  | { ok: true; confirmPreview: LinkConfirmPreview; readyToLink: true }
  | { ok: false; status: number; error: string }
> {
  const challenge = await findActiveChallenge({
    coachFirebaseUid: input.coachFirebaseUid,
    linkToken: input.linkToken,
  });
  if (!challenge?.verifiedAt || !challenge.athlete) {
    return { ok: false, status: 400, error: 'Link session invalid or expired' };
  }

  if (!challenge.confirmedAt) {
    await prisma.coach_platform_link_challenges.update({
      where: { id: challenge.id },
      data: { confirmedAt: new Date() },
    });
  }

  return {
    ok: true,
    readyToLink: true,
    confirmPreview: buildConfirmPreview(challenge.athlete),
  };
}

export async function beginFastPathLinkPreview(coachFirebaseUid: string): Promise<
  | { ok: true; linkToken: string; confirmPreview: LinkConfirmPreview }
  | { ok: false; status: number; error: string }
> {
  const athlete = await prisma.athlete.findUnique({
    where: { firebaseId: coachFirebaseUid },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      gofastHandle: true,
      email: true,
      firebaseId: true,
    },
  });
  if (!athlete?.firebaseId) {
    return { ok: false, status: 404, error: 'No athlete for this login' };
  }

  const linkToken = generateCoachLinkOpaqueToken();
  const expiresAt = new Date(Date.now() + LINK_TOKEN_TTL_MS);

  await prisma.coach_platform_link_challenges.create({
    data: {
      athleteId: athlete.id,
      coachFirebaseUid,
      channel: 'firebase_fast_path',
      verifiedAt: new Date(),
      linkTokenHash: hashCoachLinkSecret(linkToken),
      maskedDestination: athlete.email ? maskContactEmail(athlete.email) : null,
      expiresAt,
    },
  });

  return {
    ok: true,
    linkToken,
    confirmPreview: buildConfirmPreview(athlete),
  };
}

export async function consumeConfirmedLinkChallenge(input: {
  coachFirebaseUid: string;
  linkToken: string;
}): Promise<
  | {
      ok: true;
      athleteId: string;
      bindFirebase: boolean;
      athlete: {
        email: string | null;
        firstName: string | null;
        lastName: string | null;
        photoURL: string | null;
      };
    }
  | { ok: false; status: number; error: string }
> {
  const challenge = await findActiveChallenge({
    coachFirebaseUid: input.coachFirebaseUid,
    linkToken: input.linkToken,
  });
  if (!challenge?.confirmedAt || !challenge.athlete) {
    return { ok: false, status: 400, error: 'Confirm linking before continuing' };
  }
  if (challenge.consumedAt) {
    return { ok: false, status: 400, error: 'Link session already used' };
  }

  await prisma.coach_platform_link_challenges.update({
    where: { id: challenge.id },
    data: { consumedAt: new Date() },
  });

  const bindFirebase = challenge.channel !== 'firebase_fast_path';

  return {
    ok: true,
    athleteId: challenge.athlete.id,
    bindFirebase,
    athlete: {
      email: challenge.athlete.email,
      firstName: challenge.athlete.firstName,
      lastName: challenge.athlete.lastName,
      photoURL: challenge.athlete.photoURL,
    },
  };
}