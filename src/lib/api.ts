/**
 * Shared API client config for the whole frontend.
 *
 * The backend serves every route under /api. Locally that is port 4000 (see
 * backend/.env PORT=4000 and backend/API.md). In a deployed environment set
 * VITE_API_BASE_URL to the deployed API origin, e.g.
 *   VITE_API_BASE_URL=https://assetflow-api.vercel.app/api
 * Import BASE_URL from here instead of hardcoding a URL in each component.
 */

import { clearSession, getToken } from "@/lib/session";

export const BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000/api";

/** How long a request may take before it is aborted. */
const REQUEST_TIMEOUT_MS = 20_000;

/** The stored JWT — `null` when nobody is signed in. */
export { getToken } from "@/lib/session";

/**
 * JSON headers with the JWT attached.
 *
 * The Authorization header is *omitted* when there is no token — sending
 * "Bearer " (an empty credential) would turn a public request into a 401.
 */
export const authHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
};

/**
 * What happens when the API answers "Unauthorized".
 *
 * Without this the app kept showing the last data it had and every request
 * failed with a bare "Unauthorized" — the user had no idea that they had to
 * sign in again. The page they were on is remembered so they land back on it
 * after signing in.
 */
export function handleUnauthorized(): void {
  clearSession();
  clearApiCache();

  if (typeof window === "undefined") return;
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const { pathname, search } = window.location;
  // Router paths do not include the deployment base path (e.g. /assetflow).
  const route = base && pathname.startsWith(base) ? pathname.slice(base.length) || "/" : pathname;
  if (route === "/signin" || route === "/signup") return; // no loop

  const next = encodeURIComponent(`${route}${search}`);
  const target = `${import.meta.env.BASE_URL}signin?next=${next}`;
  try {
    window.location.assign(target);
  } catch {
    window.location.href = target;
  }
}

/** fetch + timeout + JSON error normalisation, shared by GET and POST/PATCH. */
async function request<T>(
  path: string,
  init: RequestInit & { method: string },
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      throw new Error("The request timed out. Please try again.");
    }
    // A CORS refusal and an API that is simply down both surface here as a
    // bare "Failed to fetch" — the browser hides everything about the reply.
    // Naming both possibilities turns a dead sign-in button into something the
    // person reading the screen can act on.
    const page =
      typeof window === "undefined" ? "this page" : window.location.origin;
    throw new Error(
      `Could not reach the AssetFlow API at ${BASE_URL}. ` +
        `It may be offline, or it may not allow ${page} to call it.`,
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    // 401 = the token expired, was revoked, or the account was deactivated
    // while the tab was open. Everything the app shows after that is stale,
    // so the session is dropped and the user is sent back to the sign-in page
    // with the page they were on kept in the URL.
    if (res.status === 401) handleUnauthorized();

    const body = await res.json().catch(() => ({}));
    const message = Array.isArray(body?.message)
      ? body.message[0]
      : body?.message;
    let detail =
      typeof message === "string"
        ? message
        : res.status === 401
          ? "Your session has expired. Please sign in again."
          : `Request failed (${res.status})`;
    if (res.status >= 500) {
      if (!message || message === "Internal server error")
        detail = "The server could not load this data. Please retry.";
      const reference = body?.requestId ?? res.headers?.get("x-request-id");
      if (
        typeof reference === "string" &&
        /^[a-zA-Z0-9._:-]{1,128}$/.test(reference)
      )
        detail += ` (reference: ${reference})`;
    }
    throw new Error(detail);
  }
  // Await first, then narrow — `as Promise<T>` only silenced the compiler
  // without ever checking the shape of the answer.
  return (await res.json()) as T;
}

/** Convenience GET that throws on non-2xx. */
export async function apiGet<T>(
  path: string,
  options: ApiGetOptions = {},
): Promise<T> {
  syncCacheOwner();
  const ttl = options.ttlMs ?? API_CACHE_TTL_MS;
  if (options.fresh || freshReads > 0 || ttl <= 0) {
    const data = await request<T>(path, { method: "GET", headers: authHeaders() });
    if (ttl > 0) remember(path, data);
    return data;
  }
  const hit = responseCache.get(path);
  if (hit && Date.now() - hit.at < ttl) return hit.data as T;
  const pending = inFlight.get(path);
  if (pending) return pending as Promise<T>;
  const promise = request<T>(path, { method: "GET", headers: authHeaders() })
    .then((data) => {
      remember(path, data);
      return data;
    })
    .finally(() => {
      inFlight.delete(path);
    });
  inFlight.set(path, promise);
  return promise;
}

/** Convenience POST/PATCH/DELETE that throws on non-2xx. */
export async function apiSend<T>(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T> {
  const result = await request<T>(path, {
    method,
    headers: authHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // Any write can change what lists, dashboards and reports return, so the
  // cached GET answers are dropped. The next read goes to the API once and
  // the views that follow reuse that fresh answer.
  clearApiCache();
  return result;
}

/* ------------------------------------------------------------------ */
/*  GET response cache                                                 */
/* ------------------------------------------------------------------ */

/**
 * Switching tabs used to start the same requests again every time a view was
 * opened: the dashboard, the reports page and the audit log each fetched on
 * mount, so going Dashboard → Reports → Dashboard cost three round trips for
 * data the browser had just received.
 *
 * A small in-memory cache keeps recent GET answers for a short time. It is
 * keyed by path and scoped to the signed-in token (a different session starts
 * with an empty cache), concurrent requests for the same path share one
 * in-flight promise, and any write — or a 401 — clears it.
 */
export const API_CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 120;

export interface ApiGetOptions {
  /** Skip the cache and always ask the API (the answer still refreshes it). */
  fresh?: boolean;
  /** How long this answer may be reused. `0` disables caching for this call. */
  ttlMs?: number;
}

interface CacheEntry {
  data: unknown;
  at: number;
}

const responseCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
let cacheOwner: string | null = null;
/** Nesting depth of {@link withFreshReads} blocks. */
let freshReads = 0;

function remember(path: string, data: unknown): void {
  responseCache.delete(path);
  responseCache.set(path, { data, at: Date.now() });
  if (responseCache.size > MAX_CACHE_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
}

/** A different signed-in user must never see the previous user's answers. */
function syncCacheOwner(): void {
  const token = getToken() ?? null;
  if (token !== cacheOwner) {
    cacheOwner = token;
    clearApiCache();
  }
}

/**
 * Run `work` with the GET cache bypassed.
 *
 * An explicit "Refresh" click must really ask the API, not replay the answer
 * from a second ago. The fresh answers still refresh the cache for the views
 * that follow, so the next tab switch stays free.
 */
export async function withFreshReads<T>(work: () => Promise<T>): Promise<T> {
  freshReads += 1;
  try {
    return await work();
  } finally {
    freshReads -= 1;
  }
}

/** Drop every cached GET answer (writes, sign-out, 401, tests). */
export function clearApiCache(): void {
  responseCache.clear();
  inFlight.clear();
}

/** Normalize { items, total } list responses into a plain array. */
export function unwrapList<T>(
  data: { items?: T[] } | T[] | null | undefined,
): T[] {
  if (Array.isArray(data)) return data;
  return data?.items ?? [];
}
