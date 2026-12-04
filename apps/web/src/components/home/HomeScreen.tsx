"use client";

import { ROOM_CODE_LENGTH } from "@yunoh/shared";
import { ArrowRight, Lock, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Logo } from "@/components/ui/Logo";
import { Panel } from "@/components/ui/Panel";
import { useProfile } from "@/hooks/useProfile";
import { api } from "@/lib/api";
import { isValidName, newProfile, type Profile } from "@/lib/profile";
import { markRoomEntered } from "@/lib/session";
import { CardFan } from "./CardFan";
import { HowToPlay } from "./HowToPlay";
import { ProfileEditor } from "./ProfileEditor";

export function HomeScreen() {
  const router = useRouter();
  const { profile, saveProfile, ready } = useProfile();
  const [draft, setDraft] = useState<Profile | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready) setDraft(profile ?? newProfile());
  }, [ready, profile]);

  const enterRoom = async (getCode: () => Promise<string>) => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      saveProfile(draft);
      const code = await getCode();
      markRoomEntered(code);
      router.push(`/room/${code}`);
    } catch {
      setError("Couldn't reach the game server. Is it running?");
      setBusy(false);
    }
  };

  const joinByCode = (e: FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code) enterRoom(async () => code);
  };

  const canPlay = !busy && draft !== null && isValidName(draft.name);

  return (
    <main className="mx-auto grid max-w-6xl gap-10 px-4 py-10 lg:grid-cols-[1.05fr_1fr] lg:py-20">
      <section className="space-y-8">
        <div className="space-y-4">
          <Logo className="text-7xl sm:text-8xl" />
          <p className="max-w-md font-display text-2xl text-white/80 sm:text-3xl">
            Match it. Stack it. Slam the buzzer.{" "}
            <span className="text-white/40">The real-time card game for 2 to 10 friends.</span>
          </p>
        </div>
        <CardFan />
        <HowToPlay />
      </section>

      <Panel className="h-fit animate-pop-in space-y-6 p-6 sm:p-8 lg:sticky lg:top-10">
        {draft ? <ProfileEditor value={draft} onChange={setDraft} /> : <div className="h-64" />}

        <div className="space-y-3">
          <Button
            size="lg"
            className="w-full"
            disabled={!canPlay}
            onClick={() => enterRoom(async () => (await api.quickPlay()).code)}
          >
            <Play className="size-5 fill-current" /> Quick play
          </Button>
          <Button
            variant="accent"
            size="lg"
            className="w-full"
            disabled={!canPlay}
            onClick={() => enterRoom(async () => (await api.createRoom()).code)}
          >
            <Lock className="size-5" /> Create private room
          </Button>
        </div>

        <form onSubmit={joinByCode} className="flex gap-2">
          <Input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="Have a code? e.g. K7Q2"
            className="font-mono uppercase placeholder:normal-case"
            maxLength={ROOM_CODE_LENGTH}
          />
          <Button
            type="submit"
            variant="secondary"
            size="icon"
            className="h-11 w-12 shrink-0"
            disabled={!canPlay || !joinCode.trim()}
            aria-label="Join room"
          >
            <ArrowRight className="size-5" />
          </Button>
        </form>

        {error && <p className="rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-200">{error}</p>}
      </Panel>
    </main>
  );
}
