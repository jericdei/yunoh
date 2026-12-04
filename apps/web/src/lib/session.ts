import { newSessionToken } from "@/lib/token";

const STORAGE_KEY = "yunoh:session";

/**
 * A secret random token identifying this browser. Sent when joining a room so a player who
 * refreshes or drops out gets their seat and score back. Never shown to other players.
 */
export function getSessionToken(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing) return existing;
  } catch {
    // Storage unavailable (private mode): fall through to a token for this page load only.
  }

  const token = newSessionToken();
  try {
    localStorage.setItem(STORAGE_KEY, token);
  } catch {
    // See above.
  }
  return token;
}

const enteredKey = (code: string) => `yunoh:entered:${code.toUpperCase()}`;

/**
 * Remembers (for this tab) that the player confirmed their name for this room, either on the
 * home screen or on the invite gate, so a refresh rejoins directly but a fresh invite link asks.
 */
export function markRoomEntered(code: string) {
  try {
    sessionStorage.setItem(enteredKey(code), "1");
  } catch {
    // Storage unavailable: the player is simply asked for their name again after a refresh.
  }
}

export function hasEnteredRoom(code: string): boolean {
  try {
    return sessionStorage.getItem(enteredKey(code)) === "1";
  } catch {
    return false;
  }
}
