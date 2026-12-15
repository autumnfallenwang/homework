import { afterEach, describe, expect, it, vi } from "vitest";
import { leaveFor, portalHref, refusalOf } from "./portal.js";
import { sessionRetryDelay } from "./session-retry.js";

describe("refusalOf", () => {
  it("reads the portal's two refusals, and only from the right status", () => {
    expect(refusalOf(401, { error: "signed_out", signInUrl: "http://p/sign-in" })).toEqual({
      error: "signed_out",
      signInUrl: "http://p/sign-in",
    });
    expect(refusalOf(403, { error: "no_access", portalUrl: "http://p" })).toEqual({
      error: "no_access",
      portalUrl: "http://p",
    });
    expect(refusalOf(403, { error: "signed_out", signInUrl: "http://p/sign-in" })).toBeNull();
    expect(refusalOf(401, { error: "no_access", portalUrl: "http://p" })).toBeNull();
  });

  it("is not fooled by the app's own errors", () => {
    expect(refusalOf(403, { error: "Forbidden" })).toBeNull();
    expect(refusalOf(403, { error: "not_linked" })).toBeNull();
    expect(refusalOf(403, { error: "wrong_origin" })).toBeNull();
    expect(refusalOf(401, null)).toBeNull();
    expect(refusalOf(503, { error: "portal_unavailable" })).toBeNull();
  });
});

describe("leaving for the portal", () => {
  afterEach(() => vi.unstubAllGlobals());

  const browser = (href: string) => {
    const location = { href, assign: vi.fn(), reload: vi.fn() };
    vi.stubGlobal("window", { location });
    return location;
  };

  it("comes back to this page, encoded", () => {
    expect(portalHref("http://p/sign-in", "http://hw/review?x=1&y=2")).toBe(
      "http://p/sign-in?return=http%3A%2F%2Fhw%2Freview%3Fx%3D1%26y%3D2",
    );
  });

  it("signed out goes to the portal's sign-in; no access reloads", () => {
    let at = browser("http://hw/child");
    leaveFor({ error: "signed_out", signInUrl: "http://p/sign-in" });
    expect(at.assign).toHaveBeenCalledWith("http://p/sign-in?return=http%3A%2F%2Fhw%2Fchild");

    at = browser("http://hw/");
    leaveFor({ error: "no_access", portalUrl: "http://p" });
    expect(at.reload).toHaveBeenCalled();
    expect(at.assign).not.toHaveBeenCalled();
  });
});

describe("sessionRetryDelay", () => {
  it("backs off 1, 2, 4, 8 seconds, then every 10", () => {
    expect([0, 1, 2, 3, 4, 9].map(sessionRetryDelay)).toEqual([
      1000, 2000, 4000, 8000, 10000, 10000,
    ]);
  });
});
