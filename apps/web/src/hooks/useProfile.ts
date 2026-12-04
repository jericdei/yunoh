"use client";

import { useCallback, useEffect, useState } from "react";
import { loadProfile, type Profile, storeProfile } from "@/lib/profile";

/** The saved player profile. `ready` is false until localStorage has been read on the client. */
export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setProfile(loadProfile());
    setReady(true);
  }, []);

  const saveProfile = useCallback((next: Profile) => {
    const saved = storeProfile(next);
    setProfile(saved);
    return saved;
  }, []);

  return { profile, saveProfile, ready };
}
