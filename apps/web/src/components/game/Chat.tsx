"use client";

import { type ChatMessage, LIMITS } from "@yunoh/shared";
import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Input } from "@/components/ui/Input";
import { PanelTitle } from "@/components/ui/Panel";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { useRoom } from "./RoomContext";

/** How long a message from someone else peeks out while the chat is closed. */
const PEEK_MS = 3_500;

/** The top-bar chat button (with an unread count) and the drawer it opens. */
export function Chat() {
  const { chat, self } = useRoom();
  const [open, setOpen] = useState(false);
  /** Last message id seen while the drawer was open. */
  const [seenId, setSeenId] = useState<number | null>(null);
  const [peek, setPeek] = useState<ChatMessage | null>(null);
  const latest = chat.at(-1);
  const latestId = latest?.id ?? 0;

  // Whatever is already there when we join counts as read.
  useEffect(() => {
    if (seenId === null && chat.length > 0) setSeenId(latestId);
  }, [seenId, chat.length, latestId]);
  useEffect(() => {
    if (open) setSeenId(latestId);
  }, [open, latestId]);

  // A new message from someone else: a sound, and a peek at it when the drawer is closed.
  const lastAnnounced = useRef<number | null>(null);
  useEffect(() => {
    const previous = lastAnnounced.current;
    lastAnnounced.current = latestId;
    if (previous === null || !latest || latest.id <= previous || latest.playerId === self.id) return;
    sound.play("chat");
    if (!open) setPeek(latest);
  }, [latest, latestId, open, self.id]);
  useEffect(() => {
    if (!peek) return;
    const timer = setTimeout(() => setPeek(null), PEEK_MS);
    return () => clearTimeout(timer);
  }, [peek]);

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

function ChatDrawer({ onClose }: { onClose: () => void }) {
  const { chat, self, send } = useRoom();
  // Uncontrolled on purpose: some phone keyboards (mid-composition, predictive text) hold text
  // React hasn't seen yet, and a controlled input re-rendering on every room update jumps the caret.
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever a message arrives
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [chat]);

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
      <motion.div
        aria-hidden
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-40 bg-felt-950/50 sm:bg-transparent"
      />
      <motion.aside
        aria-label="Chat"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", damping: 30, stiffness: 320 }}
        className="fixed top-(--app-top,0px) right-0 z-40 flex h-(--app-height,100dvh) w-full max-w-sm flex-col border-l border-white/10 bg-felt-900/95 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl shadow-black/40 backdrop-blur"
      >
        <header className="flex items-center justify-between px-4 py-2">
          <PanelTitle>Chat</PanelTitle>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="rounded-xl p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <X className="size-5" />
          </button>
        </header>

        <div
          ref={listRef}
          aria-live="polite"
          className="no-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 pb-2"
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
            autoFocus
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
      </motion.aside>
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
      <div className="min-w-0 flex-1 text-sm">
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
