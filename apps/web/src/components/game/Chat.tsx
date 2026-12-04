"use client";

import { type ChatMessage, LIMITS } from "@yunoh/shared";
import { MessagesSquare, SendHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Input } from "@/components/ui/Input";
import { PanelTitle } from "@/components/ui/Panel";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRoom } from "./RoomContext";

/** Tailwind's `lg`: from here up the chat is a sidebar beside the table, below it a dock under it. */
const SIDEBAR_QUERY = "(min-width: 64rem)";

function useChatSidebar(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(SIDEBAR_QUERY);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia(SIDEBAR_QUERY).matches,
    () => false,
  );
}

/** A sound for every new message from someone else (not for the history sent on join). */
export function useChatSound(): void {
  const { chat, self } = useRoom();
  const latest = chat.at(-1);
  const lastId = useRef<number | null>(null);
  useEffect(() => {
    const previous = lastId.current;
    lastId.current = latest?.id ?? 0;
    if (previous !== null && latest && latest.id > previous && latest.playerId !== self.id) sound.play("chat");
  }, [latest, self.id]);
}

/** The always-visible chat column beside the table, from `lg` up. */
export function ChatSidebar() {
  const sidebar = useChatSidebar();
  if (!sidebar) return null;
  return (
    <aside
      aria-label="Chat"
      className="flex w-80 shrink-0 flex-col border-l border-white/10 bg-felt-900/60 pt-[max(env(safe-area-inset-top),0.5rem)]"
    >
      <header className="flex h-10 items-center px-4">
        <PanelTitle>Chat</PanelTitle>
      </header>
      <ChatPanel />
    </aside>
  );
}

/**
 * Below `lg`: a compact chat under the game, always there. The latest message on one line and a
 * box to type in; tapping the message (or the icon) opens the whole conversation.
 */
export function ChatDock() {
  const { chat } = useRoom();
  const sidebar = useChatSidebar();
  const [expanded, setExpanded] = useState(false);
  const latest = chat.at(-1);

  // Widening the window moves the chat to the sidebar: drop the drawer so it doesn't come back.
  useEffect(() => {
    if (sidebar) setExpanded(false);
  }, [sidebar]);

  if (sidebar) return null;

  return (
    <>
      <div className="shrink-0 space-y-1 border-t border-white/10 bg-felt-950/70 px-2 pt-1.5 pb-[max(env(safe-area-inset-bottom),0.5rem)] backdrop-blur">
        {latest && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Open chat"
            className="flex w-full min-w-0 items-center gap-1.5 rounded-lg px-1 text-left text-sm"
          >
            <AvatarBadge avatar={latest.avatar} size="sm" className="size-5 rounded-md text-xs" />
            <span className="min-w-0 truncate">
              <ChatName message={latest} /> <span className="text-white/75">{latest.text}</span>
            </span>
          </button>
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Open chat"
            title="Open chat"
            className="grid size-10 shrink-0 place-items-center rounded-xl text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <MessagesSquare className="size-5" />
          </button>
          <ChatInput compact />
        </div>
      </div>
      <AnimatePresence>{expanded && <ChatDrawer onClose={() => setExpanded(false)} />}</AnimatePresence>
    </>
  );
}

function ChatName({ message }: { message: ChatMessage }) {
  const { self } = useRoom();
  const isSelf = message.playerId === self.id;
  return (
    <span className={cn("font-bold", isSelf ? "text-sun" : "text-white/90")}>{isSelf ? "You" : message.name}</span>
  );
}

/** The whole conversation: full screen on phones, a drawer on tablets. */
function ChatDrawer({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <motion.div
        aria-hidden
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-40 hidden sm:block"
      />
      <motion.aside
        aria-label="Chat"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", damping: 30, stiffness: 320 }}
        // Phones: a full screen of its own. From `sm` up: a drawer beside the table.
        className={cn(
          "fixed inset-x-0 top-(--app-top,0px) z-40 flex h-(--app-height,100dvh) flex-col bg-felt-950",
          "pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]",
          "sm:left-auto sm:w-full sm:max-w-sm sm:border-l sm:border-white/10 sm:bg-felt-900/95 sm:pl-0 sm:shadow-2xl sm:shadow-black/40 sm:backdrop-blur",
        )}
      >
        <header className="flex items-center justify-between border-b border-white/10 py-1.5 pr-1.5 pl-4 sm:border-b-0 sm:py-2 sm:pr-2">
          <PanelTitle>Chat</PanelTitle>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="rounded-xl p-3 text-white/60 transition hover:bg-white/10 hover:text-white sm:p-2"
          >
            <X className="size-6 sm:size-5" />
          </button>
        </header>
        <ChatPanel autoFocus />
      </motion.aside>
    </>
  );
}

/** The messages and the box to type in. Fills its (flex column) parent. */
function ChatPanel({ autoFocus = false }: { autoFocus?: boolean }) {
  const { chat, self } = useRoom();
  const listRef = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever a message arrives
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [chat]);

  // The list shrinks when the phone keyboard opens: stay pinned to the newest message.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => list.scrollTo({ top: list.scrollHeight }));
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div
        ref={listRef}
        aria-live="polite"
        className="no-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 pt-2 pb-2 sm:pt-0"
      >
        {chat.length === 0 ? (
          <p className="py-10 text-center text-sm text-white/40">No messages yet. Say hi 👋</p>
        ) : (
          chat.map((message, index) => (
            <ChatLine
              key={message.id}
              message={message}
              isSelf={message.playerId === self.id}
              continues={chat[index - 1]?.playerId === message.playerId}
            />
          ))
        )}
      </div>
      <div className="flex gap-2 border-t border-white/10 p-3">
        <ChatInput autoFocus={autoFocus} />
      </div>
    </>
  );
}

function ChatInput({ autoFocus = false, compact = false }: { autoFocus?: boolean; compact?: boolean }) {
  const { send } = useRoom();
  // Uncontrolled on purpose: some phone keyboards (mid-composition, predictive text) hold text
  // React hasn't seen yet, and a controlled input re-rendering on every room update jumps the caret.
  const inputRef = useRef<HTMLInputElement>(null);

  // Open the keyboard right away only where there's a real keyboard; on phones it would cover
  // the messages before you've read them.
  useEffect(() => {
    if (autoFocus && window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, [autoFocus]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = inputRef.current;
    const text = input?.value.trim();
    if (!input || !text) return;
    send({ type: "chat", text });
    input.value = "";
  };

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-1 gap-2">
      <Input
        ref={inputRef}
        placeholder="Say something…"
        maxLength={LIMITS.chatLength}
        // 16px+ text stops iOS from zooming in when the input is focused.
        className={cn("text-base", compact && "h-10 rounded-xl")}
        autoComplete="off"
        enterKeyHint="send"
      />
      <button
        type="submit"
        aria-label="Send"
        // Keep focus in the input so the phone keyboard stays open for the next message.
        onPointerDown={(e) => e.preventDefault()}
        className={cn(
          "grid shrink-0 place-items-center bg-sun text-felt-950 transition hover:brightness-110 active:scale-95",
          compact ? "size-10 rounded-xl" : "size-11 rounded-2xl",
        )}
      >
        <SendHorizontal className="size-5" />
      </button>
    </form>
  );
}

function ChatLine({ message, isSelf, continues }: { message: ChatMessage; isSelf: boolean; continues: boolean }) {
  return (
    <div className={cn("flex animate-slide-up items-start gap-2", !continues && "pt-1.5")}>
      {continues ? (
        <span className="w-7 shrink-0" />
      ) : (
        <AvatarBadge avatar={message.avatar} size="sm" className="size-7 rounded-xl text-base" />
      )}
      <div className="min-w-0 flex-1 text-base sm:text-sm">
        {!continues && (
          <span className={cn("block text-xs font-bold", isSelf ? "text-sun" : "text-white/60")}>
            {isSelf ? "You" : message.name}
          </span>
        )}
        <p className="break-words text-white/90">{message.text}</p>
      </div>
    </div>
  );
}
