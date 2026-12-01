import { redirect } from "next/navigation";

/** Legacy URL — Run hub separates workout, route, and meetup invite. */
export default function BuildARunDeprecatedPage() {
  redirect("/gorun");
}