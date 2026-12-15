import { redirect } from "next/navigation";

// Everyone signs in to homeportal now (ADR 0018). An old bookmark lands on the app, which sends a signed-out
// visitor to the portal's sign-in and back.
export default function SignInPage() {
  redirect("/");
}
