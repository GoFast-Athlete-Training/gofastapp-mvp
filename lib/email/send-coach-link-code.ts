import sgMail from '@sendgrid/mail';

let initialized = false;

function init(): boolean {
  if (initialized) return Boolean(process.env.SENDGRID_API_KEY?.trim());
  const key = process.env.SENDGRID_API_KEY?.trim();
  if (!key) return false;
  sgMail.setApiKey(key);
  initialized = true;
  return true;
}

export async function sendCoachLinkCodeEmail(to: string, code: string): Promise<void> {
  if (!init()) {
    throw new Error('SENDGRID_API_KEY is not configured');
  }
  const from =
    process.env.COACH_LINK_EMAIL_FROM?.trim() ||
    process.env.SENDGRID_FROM_EMAIL?.trim() ||
    'noreply@gofastcrushgoals.com';
  const subject = 'Your GoFast coach account link code';
  const text = `Your verification code is ${code}. It expires in 15 minutes. If you did not request this, you can ignore this email.`;
  const html = `<p>Your GoFast verification code is <strong>${code}</strong>.</p><p>It expires in 15 minutes.</p><p>If you did not request this, you can ignore this email.</p>`;
  await sgMail.send({ to, from, subject, text, html });
}