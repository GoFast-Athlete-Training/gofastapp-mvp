import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';

/** Generates and hashes one-time codes for coach platform athlete link challenges. */
export function coachLinkCodePepper(): string {
  return process.env.COACH_LINK_HASH_PEPPER?.trim() || 'gofast-coach-link-v1';
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hashCoachLinkSecret(value: string): string {
  return sha256(`${coachLinkCodePepper()}:${value}`);
}

export function generateCoachLinkOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashCoachLinkOtpCode(code: string): string {
  return hashCoachLinkSecret(String(code).trim());
}

export function generateCoachLinkOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

export function verifyCoachLinkOtpHash(storedHash: string, code: string): boolean {
  const submitted = hashCoachLinkOtpCode(code);
  try {
    const a = Buffer.from(storedHash, 'hex');
    const b = Buffer.from(submitted, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}