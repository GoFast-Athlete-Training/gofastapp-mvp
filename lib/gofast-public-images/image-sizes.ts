export const GOFAST_IMAGE_SIZE_NAMES = [
  "thumb",
  "card",
  "wide",
  "square",
  "email",
] as const;

export type GofastImageSizeName = (typeof GOFAST_IMAGE_SIZE_NAMES)[number];

export function parseGofastImageSize(raw: unknown): GofastImageSizeName | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase() as GofastImageSizeName;
  return GOFAST_IMAGE_SIZE_NAMES.includes(v) ? v : null;
}

export type ResizeSpec = {
  width: number;
  height: number;
  fit: "cover" | "inside";
};

export function resizeSpecForSize(size: GofastImageSizeName): ResizeSpec {
  switch (size) {
    case "thumb":
      return { width: 150, height: 150, fit: "cover" };
    case "card":
      return { width: 600, height: 400, fit: "cover" };
    case "wide":
      return { width: 1200, height: 630, fit: "cover" };
    case "square":
      return { width: 600, height: 600, fit: "cover" };
    case "email":
      return { width: 600, height: 2000, fit: "inside" };
    default:
      return { width: 600, height: 400, fit: "cover" };
  }
}