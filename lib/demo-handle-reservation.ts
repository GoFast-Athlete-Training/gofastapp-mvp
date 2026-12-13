function getAppManagementUrl(): string {
  return (
    process.env.GOFAST_APP_MANAGEMENT_URL?.replace(/\/$/, "") ||
    process.env.APP_MANAGEMENT_APP_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_GOFAST_APP_MANAGEMENT_URL?.replace(/\/$/, "") ||
    "http://localhost:3020"
  );
}

/** True when App Management has a demo_athletes row for this public handle. */
export async function isDemoHandleReserved(gofastHandle: string): Promise<boolean> {
  const handle = gofastHandle.trim().toLowerCase();
  if (!handle) return false;

  const url = `${getAppManagementUrl()}/api/public/demo-handle-reserved/${encodeURIComponent(handle)}`;
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store" });
    return res.status === 200;
  } catch {
    return false;
  }
}