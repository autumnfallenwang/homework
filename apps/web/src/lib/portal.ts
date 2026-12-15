// Everyone signs in to homeportal, not here (ADR 0018). The API asks the portal on every request and passes on its
// refusals; these turn one into where the browser goes next.
//
//   401 { error: "signed_out", signInUrl }   the portal's sign-in, then back to this page
//   403 { error: "no_access", portalUrl }    the "no access" screen (the session gate shows it)
//   503 { error: "portal_unavailable" }      wait and ask again: never a reason to sign in again

export type Refusal =
  | { error: "signed_out"; signInUrl: string }
  | { error: "no_access"; portalUrl: string };

/** The portal's refusal in an API answer, if it is one. */
export function refusalOf(status: number, body: unknown): Refusal | null {
  const b = body as { error?: unknown; signInUrl?: unknown; portalUrl?: unknown } | null;
  if (status === 401 && b?.error === "signed_out" && typeof b.signInUrl === "string")
    return { error: "signed_out", signInUrl: b.signInUrl };
  if (status === 403 && b?.error === "no_access" && typeof b.portalUrl === "string")
    return { error: "no_access", portalUrl: b.portalUrl };
  return null;
}

/** A portal page that comes back to `here` afterwards. The portal only returns to registered apps. */
export function portalHref(pageUrl: string, here: string): string {
  return `${pageUrl}?return=${encodeURIComponent(here)}`;
}

/** Signed out: to the portal's sign-in, coming back here. No access: reload, to the session gate's screen. */
export function leaveFor(refusal: Refusal): void {
  if (refusal.error === "no_access") {
    window.location.reload();
    return;
  }
  window.location.assign(portalHref(refusal.signInUrl, window.location.href));
}
