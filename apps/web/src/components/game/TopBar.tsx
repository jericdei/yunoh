"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/ui/Logo";
import { AudioToggles } from "./AudioToggles";
import { Chat } from "./Chat";
import { Reactions } from "./Reactions";
import { useRoom } from "./RoomContext";

export function TopBar() {
  const { room, send } = useRoom();
  const router = useRouter();
  const inGame = room.phase !== "lobby";

  const leave = () => {
    if (inGame && !window.confirm("Leave the game? Your cards go back in the deck.")) return;
    send({ type: "leave" });
    router.push("/");
  };

  return (
    <header className="flex items-center gap-2 px-3 pt-[max(env(safe-area-inset-top),0.5rem)] pb-1">
      <Logo className="text-2xl" />
      <span className="rounded-lg bg-white/5 px-2 py-1 font-mono text-xs font-bold tracking-widest text-white/60">
        {room.code}
      </span>
      {inGame && (
        <span className="rounded-lg bg-white/5 px-2 py-1 text-xs font-bold text-white/70">
          Round {room.round}/{room.settings.rounds}
        </span>
      )}
      <div className="flex-1" />
      <Reactions />
      <Chat />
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
