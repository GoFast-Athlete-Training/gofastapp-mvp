import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function isPrivateIp(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  const ipVersion = isIP(host);
  if (ipVersion === 4) {
    const parts = host.split(".").map((p) => Number(p));
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    return false;
  }
  if (ipVersion === 6) {
    const h = host.toLowerCase();
    if (h === "::1") return true;
    if (h.startsWith("fc") || h.startsWith("fd")) return true;
    if (h.startsWith("fe80")) return true;
  }
  return false;
}

export async function assertSafePublicImageImportUrl(raw: string): Promise<URL> {
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error("URL must be http or https");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Invalid URL protocol");
  }
  const host = parsed.hostname;
  if (isPrivateIp(host)) {
    throw new Error("Private network addresses are not allowed");
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Private network addresses are not allowed");
    return parsed;
  }
  const records = await lookup(host, { all: true });
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error("Private network addresses are not allowed");
    }
  }
  return parsed;
}