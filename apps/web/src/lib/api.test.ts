import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiBaseUrl, getChildren, getSession, homeFor } from "./api.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("apiBaseUrl", () => {
  it("falls back to the local dev API port", () => {
    expect(apiBaseUrl()).toBe("http://localhost:3001");
  });
});

describe("request", () => {
  it("returns parsed JSON on a 2xx", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify([{ id: "x" }]), { status: 200 })),
    );
    const children = await getChildren();
    expect(children).toEqual([{ id: "x" }]);
  });

  it("throws ApiClientError on a non-2xx with the typed body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "Not found" }), { status: 404 })),
    );
    await expect(getChildren()).rejects.toMatchObject({
      name: "ApiClientError",
      status: 404,
    });
  });

  it("ApiClientError carries the status and body", () => {
    const err = new ApiClientError(400, { error: "Validation failed" });
    expect(err.status).toBe(400);
    expect(err.message).toBe("Validation failed");
  });
});

describe("who is signed in (ADR 0018)", () => {
  const answer = (status: number, body: unknown) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(body), { status })),
    );
  const me = {
    user: { id: "u", name: "Ivy", email: "ivy@example.com", role: "child" as const },
    child: { id: "c", displayName: "Ivy" },
    portalUrl: "http://p",
  };

  it("reads the person, or the portal's refusal, without leaving the page", async () => {
    answer(200, me);
    await expect(getSession()).resolves.toEqual({ status: "ok", me });
    answer(401, { error: "signed_out", signInUrl: "http://p/sign-in" });
    await expect(getSession()).resolves.toEqual({
      status: "refused",
      refusal: { error: "signed_out", signInUrl: "http://p/sign-in" },
    });
    answer(403, { error: "no_access", portalUrl: "http://p" });
    await expect(getSession()).resolves.toMatchObject({ refusal: { error: "no_access" } });
  });

  it("★ the portal not answering is an error to wait out, never a sign-in", async () => {
    answer(503, { error: "portal_unavailable" });
    await expect(getSession()).rejects.toMatchObject({ status: 503 });
  });

  it("★ any call the portal refuses goes to its sign-in and back", async () => {
    const location = { href: "http://hw/history", assign: vi.fn(), reload: vi.fn() };
    vi.stubGlobal("window", { location });
    answer(401, { error: "signed_out", signInUrl: "http://p/sign-in" });
    await expect(getChildren()).rejects.toBeInstanceOf(ApiClientError);
    expect(location.assign).toHaveBeenCalledWith(
      "http://p/sign-in?return=http%3A%2F%2Fhw%2Fhistory",
    );
  });

  it("an app refusal doesn't leave the page", async () => {
    const location = { href: "http://hw/child", assign: vi.fn(), reload: vi.fn() };
    vi.stubGlobal("window", { location });
    answer(403, { error: "not_linked" });
    await expect(getChildren()).rejects.toMatchObject({ status: 403 });
    expect(location.assign).not.toHaveBeenCalled();
    expect(location.reload).not.toHaveBeenCalled();
  });

  it("sends a child to /child and a parent to /", () => {
    expect(homeFor(me)).toBe("/child");
    expect(homeFor({ ...me, user: { ...me.user, role: "parent" }, child: null })).toBe("/");
  });
});
