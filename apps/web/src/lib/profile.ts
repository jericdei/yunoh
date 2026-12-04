import { AVATAR_COLORS, AVATAR_EMOJIS, type Avatar, avatarSchema, playerNameSchema } from "@yunoh/shared";
import { z } from "zod";

export interface Profile {
  name: string;
  avatar: Avatar;
}

const STORAGE_KEY = "yunoh:profile";
const profileSchema = z.object({ name: playerNameSchema, avatar: avatarSchema });
const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

export function randomAvatar(): Avatar {
  return { emoji: pick(AVATAR_EMOJIS), color: pick(AVATAR_COLORS) };
}

/** A fresh profile: the player has to type a name, the avatar is a random starting point. */
export function newProfile(): Profile {
  return { name: "", avatar: randomAvatar() };
}

export function isValidName(name: string): boolean {
  return playerNameSchema.safeParse(name).success;
}

export function loadProfile(): Profile | null {
  try {
    const result = profileSchema.safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function storeProfile(profile: Profile): Profile {
  const clean = { ...profile, name: profile.name.trim() };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Storage can be unavailable (private mode); the profile still works for this session.
  }
  return clean;
}
