/**
 * Where the game server lives. Leave `NEXT_PUBLIC_SERVER_URL` unset in production to use the
 * same origin as the web app (a reverse proxy routes `/api` and `/ws` to the server).
 */
export const SERVER_URL =
  process.env.NEXT_PUBLIC_SERVER_URL ?? (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "");

/** Must be called in the browser: a same-origin setup derives the URL from `window.location`. */
export function getWebSocketUrl(): string {
  const base = SERVER_URL || window.location.origin;
  return `${base.replace(/^http/, "ws")}/ws`;
}
