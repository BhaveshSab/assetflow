import { afterEach, describe, expect, it, vi } from "vitest";

import { apiGet, apiSend, authHeaders, getToken, unwrapList, withFreshReads } from "./api";

describe("api client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("authHeaders", () => {
    it("omits the Authorization header when nobody is signed in", () => {
      expect(authHeaders()).toEqual({ "Content-Type": "application/json" });
      expect(authHeaders().Authorization).toBeUndefined();
    });

    it("attaches the bearer token when one is stored", () => {
      localStorage.setItem("token", "abc123");
      expect(authHeaders().Authorization).toBe("Bearer abc123");
      expect(getToken()).toBe("abc123");
    });
  });

  describe("unwrapList", () => {
    it("unwraps { items } responses", () => {
      expect(unwrapList({ items: [1, 2, 3] })).toEqual([1, 2, 3]);
    });

    it("passes arrays through", () => {
      expect(unwrapList([1, 2])).toEqual([1, 2]);
    });

    it("returns an empty array for null/undefined", () => {
      expect(unwrapList(null)).toEqual([]);
      expect(unwrapList(undefined)).toEqual([]);
      expect(unwrapList({})).toEqual([]);
    });
  });

  describe("apiGet", () => {
    it("returns the parsed body", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ items: [], total: 0 }),
      });
      vi.stubGlobal("fetch", fetchMock);

      const result = await apiGet<{ items: unknown[]; total: number }>(
        "/assets",
      );
      expect(result.total).toBe(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0][0])).toContain("/assets");
    });

    it("throws the API error message", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: false,
          status: 409,
          json: async () => ({ message: "Asset is already held" }),
        }),
      );

      await expect(apiGet("/assets")).rejects.toThrow("Asset is already held");
    });

    it("uses the first message when the API returns a list", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: false,
          status: 400,
          json: async () => ({ message: ["name must be longer", "other"] }),
        }),
      );

      await expect(apiGet("/assets")).rejects.toThrow("name must be longer");
    });

    it("shows a safe server error with a reference instead of a generic 500", async () => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue({
            ok: false,
            status: 500,
            headers: new Headers({ "x-request-id": "request-123" }),
            json: async () => ({ message: "Internal server error" }),
          }),
      );
      await expect(apiGet("/assets")).rejects.toThrow(
        "The server could not load this data. Please retry. (reference: request-123)",
      );
    });
    it("preserves actionable migration errors and their reference", async () => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue({
            ok: false,
            status: 503,
            json: async () => ({
              message: "Apply the database migrations",
              requestId: "migration-123",
            }),
          }),
      );
      await expect(apiGet("/bookings")).rejects.toThrow(
        "Apply the database migrations (reference: migration-123)",
      );
    });
    it("explains an unreachable backend", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockRejectedValue(new TypeError("failed")),
      );

      await expect(apiGet("/assets")).rejects.toThrow(/Could not reach/);
    });

    it("names both causes of a failed request: API down, or this page not allowed", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockRejectedValue(new TypeError("failed")),
      );

      // A CORS block and a dead API are the same event in the browser, so the
      // message must not assert one of them.
      await expect(apiGet("/assets")).rejects.toThrow(
        /may be offline, or it may not allow http:\/\/localhost:3000 to call it/,
      );
    });

    it("drops the session and sends the user back to the sign-in page on a 401", async () => {
      localStorage.setItem("token", "expired-token");
      localStorage.setItem(
        "session",
        JSON.stringify({ token: "expired-token" }),
      );

      const assign = vi.fn();
      // jsdom cannot navigate, so the redirect is observed instead.
      Object.defineProperty(window, "location", {
        configurable: true,
        value: {
          ...window.location,
          pathname: "/Dashboard",
          search: "",
          assign,
        },
      });

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: false,
          status: 401,
          json: async () => ({ message: "Unauthorized" }),
        }),
      );

      await expect(apiGet("/assets")).rejects.toThrow();

      // The stale session is gone …
      expect(localStorage.getItem("token")).toBeNull();
      expect(localStorage.getItem("session")).toBeNull();
      // … and the user is sent to the sign-in page, keeping the page they
      // were on so they can continue there after signing in.
      expect(assign).toHaveBeenCalledWith("/signin?next=%2FDashboard");
    });

    it("does not redirect in a loop when the sign-in page itself gets a 401", async () => {
      const assign = vi.fn();
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { ...window.location, pathname: "/signin", search: "", assign },
      });

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: false,
          status: 401,
          json: async () => ({ message: "Unauthorized" }),
        }),
      );

      await expect(apiGet("/assets")).rejects.toThrow();
      expect(assign).not.toHaveBeenCalled();
    });
  });

  describe("apiSend", () => {
    it("serialises the body and sends the method", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ id: "1" }),
      });
      vi.stubGlobal("fetch", fetchMock);

      await apiSend("/assets", "POST", { name: "Laptop" });

      const [, init] = fetchMock.mock.calls[0];
      expect(init.method).toBe("POST");
      expect(init.body).toBe(JSON.stringify({ name: "Laptop" }));
    });

    it("does not send a body when none is given", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      });
      vi.stubGlobal("fetch", fetchMock);

      await apiSend("/notifications/read-all", "POST");

      const [, init] = fetchMock.mock.calls[0];
      expect(init.body).toBeUndefined();
    });
  });
  describe("GET cache", () => {
    const ok = (data: unknown) => ({ ok: true, json: async () => data });

    it("reuses a recent GET answer instead of calling the API again", async () => {
      const fetchMock = vi.fn().mockResolvedValue(ok({ items: [1], total: 1 }));
      vi.stubGlobal("fetch", fetchMock);

      const first = await apiGet("/reports/dashboard");
      const second = await apiGet("/reports/dashboard");

      expect(second).toEqual(first);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("caches each path separately", async () => {
      const fetchMock = vi
        .fn()
        .mockImplementation((url: string) => Promise.resolve(ok({ url })));
      vi.stubGlobal("fetch", fetchMock);

      await apiGet("/reports/dashboard");
      await apiGet("/activity");
      await apiGet("/reports/dashboard");

      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("shares one request between concurrent callers", async () => {
      let resolve!: (value: unknown) => void;
      const fetchMock = vi
        .fn()
        .mockReturnValue(new Promise((r) => (resolve = r)));
      vi.stubGlobal("fetch", fetchMock);

      const a = apiGet("/reports/summary");
      const b = apiGet("/reports/summary");
      resolve(ok({ total: 3 }));

      expect(await Promise.all([a, b])).toEqual([{ total: 3 }, { total: 3 }]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("asks the API again once the TTL has passed", async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
        const fetchMock = vi
          .fn()
          .mockResolvedValueOnce(ok({ n: 1 }))
          .mockResolvedValueOnce(ok({ n: 2 }));
        vi.stubGlobal("fetch", fetchMock);

        expect(await apiGet("/reports/dashboard")).toEqual({ n: 1 });
        vi.setSystemTime(new Date("2026-01-01T00:00:31Z"));
        expect(await apiGet("/reports/dashboard")).toEqual({ n: 2 });
        expect(fetchMock).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it("can be bypassed with fresh: true", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(ok({ n: 1 }))
        .mockResolvedValueOnce(ok({ n: 2 }));
      vi.stubGlobal("fetch", fetchMock);

      await apiGet("/assets");
      expect(await apiGet("/assets", { fresh: true })).toEqual({ n: 2 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("drops cached answers after a write", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(ok({ items: [1] }))
        .mockResolvedValueOnce(ok({ ok: true }))
        .mockResolvedValueOnce(ok({ items: [1, 2] }));
      vi.stubGlobal("fetch", fetchMock);

      await apiGet("/assets");
      await apiSend("/assets", "POST", { name: "Laptop" });
      expect(await apiGet("/assets")).toEqual({ items: [1, 2] });
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("starts empty when the signed-in user changes", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(ok({ who: "a" }))
        .mockResolvedValueOnce(ok({ who: "b" }));
      vi.stubGlobal("fetch", fetchMock);

      localStorage.setItem("token", "token-a");
      expect(await apiGet("/auth/me")).toEqual({ who: "a" });
      localStorage.setItem("token", "token-b");
      expect(await apiGet("/auth/me")).toEqual({ who: "b" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("does not cache a failed GET", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          json: async () => ({ message: "boom" }),
        })
        .mockResolvedValueOnce(ok({ ok: true }));
      vi.stubGlobal("fetch", fetchMock);

      await expect(apiGet("/assets")).rejects.toThrow("boom");
      expect(await apiGet("/assets")).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("bypasses the cache inside withFreshReads and refreshes it", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(ok({ n: 1 }))
        .mockResolvedValueOnce(ok({ n: 2 }));
      vi.stubGlobal("fetch", fetchMock);

      expect(await apiGet("/assets")).toEqual({ n: 1 });

      // An explicit Refresh click must reach the API, not replay { n: 1 }.
      const refreshed = await withFreshReads(() => apiGet("/assets"));
      expect(refreshed).toEqual({ n: 2 });
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // The fresh answer replaced the cached one, so the next read is free.
      expect(await apiGet("/assets")).toEqual({ n: 2 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("restores caching even when the fresh read fails", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(ok({ n: 1 }))
        .mockRejectedValueOnce(new Error("offline"));
      vi.stubGlobal("fetch", fetchMock);

      expect(await apiGet("/assets")).toEqual({ n: 1 });
      await expect(
        withFreshReads(() => apiGet("/assets")),
      ).rejects.toThrow(/Could not reach/);

      // The failure did not leave the bypass switched on.
      expect(await apiGet("/assets")).toEqual({ n: 1 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
