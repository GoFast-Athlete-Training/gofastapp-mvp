export function getAppManagementUrl(): string {
  return (
    process.env.GOFAST_APP_MANAGEMENT_URL?.replace(/\/$/, "") ||
    process.env.APP_MANAGEMENT_APP_URL?.replace(/\/$/, "") ||
    process.env.NEXT_PUBLIC_GOFAST_APP_MANAGEMENT_URL?.replace(/\/$/, "") ||
    "http://localhost:3020"
  );
}