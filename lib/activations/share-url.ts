export function activationShareUrl(slug: string): string {
  const content =
    process.env.NEXT_PUBLIC_CONTENT_PUBLIC_URL?.replace(/\/$/, "") ||
    process.env.GOFAST_CONTENT_PUBLIC_URL?.replace(/\/$/, "");
  const path = `/activation/${encodeURIComponent(slug.trim())}`;
  if (content) return `${content}${path}`;
  return path;
}