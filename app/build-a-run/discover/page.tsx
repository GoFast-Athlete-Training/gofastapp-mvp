import { redirect } from "next/navigation";

/** Legacy URL — route search lives on the Run hub. */
export default function BuildARunDiscoverRedirectPage() {
  redirect("/gorun/routes/discover");
}