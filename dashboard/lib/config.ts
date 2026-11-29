// Backend location. Override with NEXT_PUBLIC_BACKEND_URL (e.g. http://192.168.1.20:8000
// or an https tunnel). Pages also accept ?backend=<url> so a phone can point at a tunnel
// without rebuilding.

export const DEFAULT_BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL?.replace(/\/+$/, "") || "http://localhost:8000";

/** Visit ids that always render the hand-written fixture instead of calling the backend. */
export const FIXTURE_VISIT_IDS = new Set(["demo", "fixture"]);

export function resolveBackendUrl(override?: string | null): string {
  const raw = override?.trim();
  if (raw) return raw.replace(/\/+$/, "");
  return DEFAULT_BACKEND_URL;
}

export function toWsUrl(httpUrl: string, path: string): string {
  const u = new URL(path, httpUrl.endsWith("/") ? httpUrl : httpUrl + "/");
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  return u.toString();
}

/** Photo urls in the state are backend-relative ("/media/v1/p.jpg"). Fixture urls are served by Next. */
export function mediaUrl(url: string, backendUrl: string, fromFixture: boolean): string {
  if (/^(https?:|data:|blob:)/.test(url)) return url;
  // Sample photos ship with the dashboard (also used by the seeded cloud visit).
  if (fromFixture || url.startsWith("/fixtures/")) return url;
  return backendUrl + (url.startsWith("/") ? url : "/" + url);
}
