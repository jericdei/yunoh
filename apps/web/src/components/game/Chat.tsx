"use client";

import { type ChatMessage, LIMITS } from "@yunoh/shared";
import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Input } from "@/components/ui/Input";
import { PanelTitle } from "@/components/ui/Panel";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRoom } from "./RoomContext";

/** How long a message from someone else peeks out while the chat is closed. */
const PEEK_MS = 3_500;

/** Tailwind's `lg`: from here up the chat is docked beside the table instead of behind a button. */
const DOCKED_QUERY = "(min-width: 64rem)";

function useChatDocked(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = window.matchMedia(DOCKED_QUERY);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => window.matchMedia(DOCKED_QUERY).matches,
    () => false,
  );
}

/**
 * Below `lg`: the top-bar chat button (with an unread count), a peek at new messages, and the
 * chat it opens (full screen on phones, a drawer on tablets). From `lg` up the chat is always in
 * `ChatSidebar`, so this only plays the sound for new messages.
 */
export function Chat() {
  const { chat, self } = useRoom();
  const docked = useChatDocked();
  const [open, setOpen] = useState(false);
  const showing = docked || open;
  /** Last message id seen while the chat was on screen. */
  const [seenId, setSeenId] = useState<number | null>(null);
  const [peek, setPeek] = useState<ChatMessage | null>(null);
  const latest = chat.at(-1);
  const latestId = latest?.id ?? 0;

  // Whatever is already there when we join counts as read.
  useEffect(() => {
    if (seenId === null && chat.length > 0) setSeenId(latestId);
  }, [seenId, chat.length, latestId]);
  useEffect(() => {
    if (showing) setSeenId(latestId);
  }, [showing, latestId]);

  // A new message from someone else: a sound, and a peek at it when the chat isn't on screen.
  const lastAnnounced = useRef<number | null>(null);
  useEffect(() => {
    const previous = lastAnnounced.current;
    lastAnnounced.current = latestId;
    if (previous === null || !latest || latest.id <= previous || latest.playerId === self.id) return;
    sound.play("chat");
    if (!showing) setPeek(latest);
  }, [latest, latestId, showing, self.id]);
  useEffect(() => {
    if (!peek) return;
    const timer = setTimeout(() => setPeek(null), PEEK_MS);
    return () => clearTimeout(timer);
  }, [peek]);

  // Widening the window docks the chat: drop the drawer so it doesn't come back on narrowing.
  useEffect(() => {
    if (docked) setOpen(false);
  }, [docked]);

  if (docked) return null;

  const unread = seenId === null ? 0 : chat.filter((m) => m.id > seenId && m.playerId !== self.id).length;
  const openChat = () => {
    setPeek(null);
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openChat())}
        aria-label={unread > 0 ? `Chat, ${unread} unread` : "Chat"}
        aria-expanded={open}
        title="Chat"
        className="relative rounded-xl p-2 text-white/70 transition hover:bg-white/10 hover:text-white"
      >
        <MessageCircle className="size-5" />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 grid h-4 min-w-4 animate-pop-in place-items-center rounded-full bg-rose-500 px-1 text-[10px] leading-none font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {peek && !open && (
          <motion.button
            key={peek.id}
            type="button"
            onClick={openChat}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            className="fixed top-[calc(var(--app-top,0px)+3.5rem)] right-3 z-40 flex max-w-[min(20rem,calc(100vw-1.5rem))] items-center gap-2 rounded-2xl bg-felt-800/95 py-1.5 pr-3 pl-1.5 text-left text-sm shadow-lg ring-1 ring-white/10"
          >
            <AvatarBadge avatar={peek.avatar} size="sm" className="size-7 rounded-xl text-base" />
            <span className="min-w-0 truncate">
              <span className="font-bold">{peek.name}</span> <span className="text-white/80">{peek.text}</span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>{open && <ChatDrawer onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

/** The always-visible chat column beside the table, from `lg` up. */
export function ChatSidebar() {
  const docked = useChatDocked();
  if (!docked) return null;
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
  const { chat, self, send } = useRoom();
  // Uncontrolled on purpose: some phone keyboards (mid-composition, predictive text) hold text
  // React hasn't seen yet, and a controlled input re-rendering on every room update jumps the caret.
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Open the keyboard right away only where there's a real keyboard; on phones it would cover
  // the messages before you've read them.
  useEffect(() => {
    if (autoFocus && window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, [autoFocus]);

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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = inputRef.current;
    const text = input?.value.trim();
    if (!input || !text) return;
    send({ type: "chat", text });
    input.value = "";
  };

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

      <form onSubmit={submit} className="flex gap-2 border-t border-white/10 p-3">
        <Input
          ref={inputRef}
          placeholder="Say something…"
          maxLength={LIMITS.chatLength}
          // 16px+ text stops iOS from zooming in when the input is focused.
          className="text-base"
          autoComplete="off"
          enterKeyHint="send"
        />
        <button
          type="submit"
          aria-label="Send"
          // Keep focus in the input so the phone keyboard stays open for the next message.
          onPointerDown={(e) => e.preventDefault()}
          className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sun text-felt-950 transition hover:brightness-110 active:scale-95"
        >
          <SendHorizontal className="size-5" />
        </button>
      </form>
    </>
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
