import { redirect } from "next/navigation";

/** Legacy URL — use Run hub route builder. */
export default function BuildARunRoutesNewRedirectPage() {
  redirect("/gorun/routes/new");
}