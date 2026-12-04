"use client";

import { useAppHeight } from "@/hooks/useAppHeight";
import { FlyLayer } from "./FlyLayer";
import { Lobby } from "./Lobby";
import { Champion, RoundResults } from "./Results";
import { useRoom } from "./RoomContext";
import { Splash } from "./Splash";
import { Table } from "./Table";
import { Toasts } from "./Toasts";
import { TopBar } from "./TopBar";

/** The whole room, pinned to the visible viewport so phones never scroll the page. */
export function GameScreen() {
  useAppHeight();
  const { room } = useRoom();

  return (
    <div className="fixed inset-x-0 top-(--app-top,0px) mx-auto flex h-(--app-height,100dvh) max-w-5xl flex-col overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-[-20%] top-[18%] bottom-[22%] -z-10 rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(255,201,60,0.07),rgba(62,224,176,0.05)_45%,transparent_70%)]"
      />
      <TopBar />
      {room.phase === "lobby" && <Lobby />}
      {room.phase === "playing" && room.table && <Table />}
      {room.phase === "roundEnd" && <RoundResults />}
      {room.phase === "gameEnd" && <Champion />}
      <FlyLayer />
      <Splash />
      <Toasts />
    </div>
  );
}
