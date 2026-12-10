"use client";

import { useAppHeight } from "@/hooks/useAppHeight";
import { Bubbles } from "./Bubbles";
import { ChatDock, ChatSidebar, useChatSound } from "./Chat";
import { FlyLayer } from "./FlyLayer";
import { Lobby } from "./Lobby";
import { ReactionBar, ReactionStage } from "./Reactions";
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
  useChatSound();

  return (
    // From `lg` up the chat sits beside the table, so the screen grows by its width (w-80 = 20rem).
    <div className="fixed inset-x-0 top-(--app-top,0px) mx-auto flex h-(--app-height,100dvh) max-w-5xl overflow-clip lg:max-w-[84rem]">
      {/* `overflow-clip`, not `hidden`: the glow spills past the edges, and a hidden-overflow box can
          still be scrolled (by focus or scrollIntoView), sliding the whole screen sideways. */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-clip">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-[-20%] top-[18%] bottom-[22%] -z-10 rounded-[50%] bg-[radial-gradient(ellipse_at_center,rgba(255,201,60,0.07),rgba(62,224,176,0.05)_45%,transparent_70%)]"
        />
        <TopBar />
        {room.phase === "lobby" && <Lobby />}
        {room.phase === "playing" && room.table && <Table />}
        {room.phase === "roundEnd" && <RoundResults />}
        {room.phase === "gameEnd" && <Champion />}
        <ReactionBar />
        <ChatDock />
      </div>
      <ChatSidebar />
      <FlyLayer />
      <Bubbles />
      <ReactionStage />
      <Splash />
      <Toasts />
    </div>
  );
}
