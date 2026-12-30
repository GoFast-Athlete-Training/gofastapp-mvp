import { redirect } from "next/navigation";

/** Legacy route — athlete-facing name is GoFast With Me profile. */
export default function ProfileSpineRedirect() {
  redirect("/profile/gofast-with-me");
}