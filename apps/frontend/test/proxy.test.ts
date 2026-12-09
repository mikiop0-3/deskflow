// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { allowed, proxy } from "../src/lib/server/proxy";
beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
  vi.stubEnv("API_INTERNAL_URL", "http://backend:4000");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function req(
  path: string,
  method = "GET",
  extra: Record<string, string> = {},
  body?: string,
) {
  return new NextRequest(`http://localhost:3000/api/backend/${path}`, {
    method,
    headers: {
      Origin: "http://localhost:3000",
      "X-DeskFlow-Request": "1",
      "Content-Type": "application/json",
      Cookie: "deskflow_session=test-token",
      ...extra,
    },
    body,
  });
}
describe("BFF session and CSRF boundary", () => {
  it("stores login token only in an HttpOnly SameSite cookie, never JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ accessToken: "sensitive-jwt", expiresIn: 900 }),
        ),
    );
    const response = await proxy(
      req(
        "auth/login",
        "POST",
        {},
        '{"email":"example@example.test","password":"test"}',
      ),
      ["auth", "login"],
    );
    expect(await response.json()).toEqual({ authenticated: true });
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    expect(response.headers.get("set-cookie")).toContain("SameSite=strict");
    expect(response.headers.get("set-cookie")).toContain("Max-Age=900");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("uses Secure __Host- cookies for HTTPS deployments", async () => {
    vi.stubEnv("APP_ORIGIN", "https://deskflow.example");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ accessToken: "test", expiresIn: 900 }),
        ),
    );
    const response = await proxy(
      req("auth/login", "POST", { Origin: "https://deskflow.example" }, "{}"),
      ["auth", "login"],
    );
    expect(response.headers.get("set-cookie")).toContain(
      "__Host-deskflow_session=",
    );
    expect(response.headers.get("set-cookie")).toContain("Secure");
  });
  it("rejects cross-origin and missing custom-header mutations without contacting Nest", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const headers of [
      { Origin: "https://attacker.example" },
      { "X-DeskFlow-Request": "" },
      { "Sec-Fetch-Site": "cross-site" },
    ] as Record<string, string>[]) {
      expect(
        (await proxy(req("auth/logout", "POST", headers), ["auth", "logout"]))
          .status,
      ).toBe(403);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it("forwards only the cookie Bearer token to the fixed backend", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ id: "user" }));
    vi.stubGlobal("fetch", fetch);
    await proxy(req("users/me", "GET", { Authorization: "Bearer forged" }), [
      "users",
      "me",
    ]);
    expect(fetch).toHaveBeenCalledWith(
      "http://backend:4000/api/users/me",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
        }),
        cache: "no-store",
      }),
    );
  });
  it("clears expired cookies but retains cookie on failed logout revocation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("{}", { status: 401 })),
    );
    expect(
      (await proxy(req("users/me"), ["users", "me"])).headers.get("set-cookie"),
    ).toContain("Max-Age=0");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("{}", { status: 503 })),
    );
    const failed = await proxy(req("auth/logout", "POST"), ["auth", "logout"]);
    expect(failed.status).toBe(503);
    expect(failed.headers.get("set-cookie")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );
    expect(
      (await proxy(req("auth/logout", "POST"), ["auth", "logout"])).headers.get(
        "set-cookie",
      ),
    ).toContain("Max-Age=0");
  });
  it("blocks unsupported paths and unauthenticated access", async () => {
    expect(allowed("../auth/login", "POST")).toBe(false);
    expect(allowed("https://attacker.example", "GET")).toBe(false);
    expect(allowed("tickets", "DELETE")).toBe(false);
    expect(
      (await proxy(req("users/me", "GET", { Cookie: "" }), ["users", "me"]))
        .status,
    ).toBe(401);
  });
  it("rejects malformed and oversized bodies", async () => {
    expect(
      (await proxy(req("tickets", "POST", {}, "{"), ["tickets"])).status,
    ).toBe(400);
    expect(
      (
        await proxy(req("tickets", "POST", {}, "x".repeat(129 * 1024)), [
          "tickets",
        ])
      ).status,
    ).toBe(413);
  });
  it("sanitizes upstream connection failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("private-internal-url")),
    );
    const result = await proxy(req("users/me"), ["users", "me"]);
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain("private-internal-url");
  });
});
