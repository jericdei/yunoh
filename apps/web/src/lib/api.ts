import { SERVER_URL } from "./config";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${SERVER_URL}${path}`, init);
  if (!response.ok) throw new Error(`Request to ${path} failed (${response.status})`);
  return response.json() as Promise<T>;
}

/** REST calls to the game server. Everything in a room goes over the WebSocket instead. */
export const api = {
  createRoom: () => request<{ code: string }>("/api/rooms", { method: "POST" }),
  quickPlay: () => request<{ code: string }>("/api/rooms/quick", { method: "POST" }),
};
