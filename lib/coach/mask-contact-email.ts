/** Mask email for UI: first char of local part + ***@domain */
export function maskContactEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf('@');
  if (at <= 0) return '***';
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const head = local.charAt(0) || '*';
  return `${head}***@${domain}`;
}