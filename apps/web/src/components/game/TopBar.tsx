"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/cn";
import { AudioToggles } from "./AudioToggles";
import { useRoom } from "./RoomContext";
import { DealerBadge, leaderIds, Score } from "./Seats";

export function TopBar() {
  const { room, send, self } = useRoom();
  const leaders = leaderIds(room.players);
  const router = useRouter();
  const inGame = room.phase !== "lobby";

  const leave = () => {
    if (inGame && !window.confirm("Leave the game? Your cards go back in the deck.")) return;
    send({ type: "leave" });
    router.push("/");
  };

  return (
    <header className="flex items-center gap-1.5 px-2 pt-[max(env(safe-area-inset-top),0.5rem)] pb-1 sm:gap-2 sm:px-3">
      {/* Compact on phones mid-game, so the bar never runs off the screen. */}
      <Logo className={cn("shrink-0 text-2xl", inGame && "max-sm:text-xl")} />
      {/* On phones the code makes room for your score during a game; it's in the lobby for inviting. */}
      <span
        className={cn(
          "rounded-lg bg-white/5 px-2 py-1 font-mono text-xs font-bold tracking-widest text-white/60",
          inGame && "hidden sm:inline",
        )}
      >
        {room.code}
      </span>
      {inGame && (
        <span className="shrink-0 rounded-lg bg-white/5 px-2 py-1 text-xs font-bold whitespace-nowrap text-white/70">
          <span className="max-sm:hidden">Round </span>
          <span className="sm:hidden">R</span>
          {room.round}/{room.settings.rounds}
        </span>
      )}
      {inGame && (
        // You don't have a seat at the table, so your own score (and dealer badge) lives here.
        <span className="relative flex shrink-0 items-center gap-1.5 rounded-lg bg-white/5 py-1 pr-2 pl-1.5 text-xs font-bold whitespace-nowrap">
          {room.table?.dealerId === self.id && <DealerBadge className="relative" />}
          <span className="text-white/60">You</span>
          <Score score={self.score} leading={leaders.has(self.id)} className="mt-0 text-xs" />
        </span>
      )}
      <div className="flex-1" />
      <AudioToggles />
      <button
        type="button"
        onClick={leave}
        aria-label="Leave room"
        title="Leave room"
        className="rounded-xl p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
      >
        <LogOut className="size-5" />
      </button>
    </header>
  );
}
