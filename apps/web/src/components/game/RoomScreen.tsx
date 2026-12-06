"use client";

import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ProfileEditor } from "@/components/home/ProfileEditor";
import { Button } from "@/components/ui/Button";
import { FullScreenMessage, Spinner } from "@/components/ui/Feedback";
import { Panel } from "@/components/ui/Panel";
import { useBackGuard } from "@/hooks/useBackGuard";
import { useGameSounds } from "@/hooks/useGameSounds";
import { useProfile } from "@/hooks/useProfile";
import { useRoomConnection } from "@/hooks/useRoomConnection";
import { isValidName, newProfile, type Profile } from "@/lib/profile";
import { hasEnteredRoom, markRoomEntered } from "@/lib/session";
import { GameScreen } from "./GameScreen";
import { RoomProvider } from "./RoomContext";

export function RoomScreen({ code }: { code: string }) {
  const { profile, saveProfile, ready } = useProfile();
  /** Invite links always ask for a name first; coming from the home screen (or refreshing) doesn't. */
  const [entered, setEntered] = useState<boolean | null>(null);
  useEffect(() => setEntered(hasEnteredRoom(code)), [code]);

  const join = useCallback(
    (next: Profile) => {
      saveProfile(next);
      markRoomEntered(code);
      setEntered(true);
    },
    [code, saveProfile],
  );

  if (!ready || entered === null)
    return (
      <FullScreenMessage title="Loading…">
        <Spinner />
      </FullScreenMessage>
    );
  if (!profile || !entered) return <JoinGate code={code} initial={profile} onJoin={join} />;
  return <ConnectedRoom code={code} profile={profile} onProfileChange={saveProfile} />;
}

function ConnectedRoom({
  code,
  profile,
  onProfileChange,
}: {
  code: string;
  profile: Profile;
  onProfileChange: (profile: Profile) => void;
}) {
  const { room, status, error, kicked, bus, send, chat } = useRoomConnection(code, profile);
  useGameSounds(room, bus);
  useBackGuard(() => send({ type: "leave" }));
  const rename = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!isValidName(trimmed) || trimmed === profile.name) return;
      onProfileChange({ ...profile, name: trimmed });
      send({ type: "rename", name: trimmed });
    },
    [profile, onProfileChange, send],
  );

  if (error) {
    return (
      <FullScreenMessage title={kicked ? "Kicked" : "Oops!"}>
        <p className="text-white/60">{error}</p>
        {kicked ? (
          <div className="flex justify-center gap-3">
            {/* The tab remembers this room, so reloading joins it straight away. */}
            <Button onClick={() => window.location.reload()}>Join again</Button>
            <HomeLink />
          </div>
        ) : (
          <HomeLink />
        )}
      </FullScreenMessage>
    );
  }
  if (status === "disconnected") {
    return (
      <FullScreenMessage title="Connection lost">
        <p className="text-white/60">We couldn't reach the game server.</p>
        <div className="flex justify-center gap-3">
          <Button onClick={() => window.location.reload()}>Try again</Button>
          <HomeLink />
        </div>
      </FullScreenMessage>
    );
  }
  if (!room)
    return (
      <FullScreenMessage title={`Joining ${code}…`}>
        <Spinner />
      </FullScreenMessage>
    );

  return (
    <RoomProvider room={room} send={send} bus={bus} rename={rename} chat={chat}>
      <GameScreen />
      {status === "reconnecting" && (
        <div
          role="status"
          className="fixed top-3 left-1/2 z-50 flex -translate-x-1/2 animate-pop-in items-center gap-2 rounded-full bg-felt-900/90 px-4 py-2 text-sm font-semibold shadow-lg ring-1 ring-white/10"
        >
          <LoaderCircle className="size-4 animate-spin text-sun" />
          Reconnecting…
        </div>
      )}
    </RoomProvider>
  );
}

function JoinGate({
  code,
  initial,
  onJoin,
}: {
  code: string;
  initial: Profile | null;
  onJoin: (profile: Profile) => void;
}) {
  const [draft, setDraft] = useState(() => initial ?? newProfile());

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <Panel className="w-full max-w-md animate-pop-in space-y-6 p-6 sm:p-8">
        <div>
          <p className="text-sm font-bold tracking-[0.2em] text-white/50 uppercase">You're invited to</p>
          <h1 className="font-mono text-3xl font-bold tracking-widest">{code}</h1>
        </div>
        <ProfileEditor value={draft} onChange={setDraft} />
        <Button size="lg" className="w-full" disabled={!isValidName(draft.name)} onClick={() => onJoin(draft)}>
          Jump in
        </Button>
      </Panel>
    </main>
  );
}

function HomeLink() {
  return (
    <Link
      href="/"
      className="inline-block rounded-2xl px-5 py-2.5 font-display font-bold text-white/70 transition hover:bg-white/10 hover:text-white"
    >
      Back home
    </Link>
  );
}
