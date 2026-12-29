export function activationShareUrl(slug: string): string {
  const activationsHost =
    process.env.NEXT_PUBLIC_ACTIVATIONS_PUBLIC_URL?.replace(/\/$/, "") ||
    process.env.ACTIVATIONS_PUBLIC_URL?.replace(/\/$/, "");
  const trimmed = slug.trim();
  if (activationsHost) return `${activationsHost}/${encodeURIComponent(trimmed)}`;
  const content =
    process.env.NEXT_PUBLIC_CONTENT_PUBLIC_URL?.replace(/\/$/, "") ||
    process.env.GOFAST_CONTENT_PUBLIC_URL?.replace(/\/$/, "");
  const path = `/activation/${encodeURIComponent(trimmed)}`;
  if (content) return `${content}${path}`;
  return path;
}