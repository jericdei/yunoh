"use client";

import {
  type Card,
  type CardColor,
  canBuzz,
  canPlay,
  colorsOf,
  isSameNumberCard,
  isSwapCard,
  needsColor,
  type PlayContext,
} from "@yunoh/shared";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useCountdown } from "@/hooks/useCountdown";
import { cn } from "@/lib/cn";
import { sound } from "@/lib/sound";
import { Buzzer } from "./Buzzer";
import { ChallengePrompt } from "./ChallengePrompt";
import { ColorPicker } from "./ColorPicker";
import { Hand } from "./Hand";
import { Piles } from "./Piles";
import { playerName, useRoom } from "./RoomContext";
import { placeLabel, Seats } from "./Seats";
import { SwapPicker } from "./SwapPicker";

const EMPTY = new Set<string>();

/** The game in progress: other players on top, the piles in the middle, your hand at the bottom. */
export function Table() {
  const { room, self, send, isActive, isMyTurn } = useRoom();
  const table = room.table!;
  const rules = room.settings;
  const hand = table.hand;
  const [selected, setSelected] = useState<Set<string>>(EMPTY);
  /** The card lifted by a first tap: tapping it again plays it. */
  const [raised, setRaised] = useState<string | null>(null);
  /** Cards waiting for a color before they're played. */
  const [wildFor, setWildFor] = useState<string[] | null>(null);
  /** No Mercy: a 7 waiting for the player to swap hands with. */
  const [swapFor, setSwapFor] = useState<string[] | null>(null);
  const swapTargets = room.players.filter((p) => p.id !== self.id && p.inRound && p.place === null && !p.isEliminated);

  // A new turn, a new hand or a drawn card: start over.
  // biome-ignore lint/correctness/useExhaustiveDependencies: these are the triggers
  useEffect(() => {
    setSelected(EMPTY);
    setWildFor(null);
    setSwapFor(null);
    setRaised(null);
  }, [table.turnId, hand.length, table.drawnCardId, table.pendingDraw, table.pendingColor, table.side]);

  const top = table.discard.at(-1)!;
  const context = useMemo<PlayContext>(
    () => ({ top, color: table.color, pendingDraw: table.pendingDraw, pendingColor: table.pendingColor, rules }),
    [top, table.color, table.pendingDraw, table.pendingColor, rules],
  );
  const playable = useMemo(() => {
    if (!isMyTurn || table.awaitingColor) return EMPTY;
    const candidates = table.drawnCardId ? hand.filter((c) => c.id === table.drawnCardId) : hand;
    return new Set(candidates.filter((card) => canPlay(card, context)).map((card) => card.id));
  }, [isMyTurn, table, hand, context]);

  const play = (cardIds: string[], color?: CardColor, targetId?: string) => {
    send({ type: "play", cardIds, color, targetId });
    setSelected(EMPTY);
    setWildFor(null);
    setSwapFor(null);
    setRaised(null);
  };

  /** Play these cards, first asking for whatever the last one needs: a color, or who to swap with. */
  const startPlay = (cardIds: string[]) => {
    const last = hand.find((c) => c.id === cardIds.at(-1));
    if (!last) return;
    if (needsColor(last)) return setWildFor(cardIds);
    // A 7 that isn't your last card, with more than one player to pick from.
    if (isSwapCard(last, rules) && hand.length > cardIds.length && swapTargets.length > 1) return setSwapFor(cardIds);
    play(cardIds);
  };

  const onTap = (card: Card) => {
    if (selected.size > 0) {
      const first = hand.find((c) => selected.has(c.id));
      if (selected.has(card.id) || (first && isSameNumberCard(first, card))) {
        const next = new Set(selected);
        if (next.has(card.id)) next.delete(card.id);
        else next.add(card.id);
        sound.play("select");
        return setSelected(next);
      }
      setSelected(EMPTY); // Another card: start over with it.
    }
    if (!playable.has(card.id)) {
      setRaised(null);
      sound.play("error");
      return;
    }
    const hasTwin = hand.some((other) => other.id !== card.id && isSameNumberCard(card, other));
    if (rules.multiDrop && hasTwin && !table.drawnCardId) {
      // Selecting is already a step before playing (there's a Play button), so no lift first.
      setRaised(null);
      sound.play("select");
      return setSelected(new Set([card.id]));
    }
    // First tap lifts the card, so a crowded hand doesn't play the wrong one by accident.
    if (raised !== card.id) {
      sound.play("select");
      return setRaised(card.id);
    }
    setRaised(null);
    startPlay([card.id]);
  };

  const canDraw = isMyTurn && !table.awaitingColor && !table.drawnCardId;
  const draw = () => {
    if (canDraw) send({ type: "draw" });
  };

  // Same rule as the server: on your turn, about to go down to one card. Or late, if you forgot.
  const onTime = isMyTurn && !table.awaitingColor && canBuzz(hand, context, table.drawnCardId);
  const canCall = isActive && !self.hasCalled && (onTime || self.isCatchable);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Seats />
      <div className="relative grid min-h-0 flex-1 place-items-center">
        <RoundClock />
        <Piles canDraw={canDraw} onDraw={draw} />
        <AnimatePresence>{isMyTurn && selected.size === 0 && <ChallengePrompt onTake={draw} />}</AnimatePresence>
      </div>

      <div className="relative z-10 space-y-1 pb-1 lg:pb-[max(env(safe-area-inset-bottom),0.25rem)]">
        <AnimatePresence>
          {self.isCatchable && (
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mx-3 rounded-xl bg-coral/20 px-3 py-1.5 text-center text-sm font-bold text-coral ring-1 ring-coral/40"
            >
              You forgot the buzzer! Hit it before someone catches you!
            </motion.p>
          )}
        </AnimatePresence>
        <div className="flex items-center gap-2 px-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Status
              selectedCount={selected.size}
              hasRaised={raised !== null}
              onPlaySelected={() => {
                const ids = hand.filter((c) => selected.has(c.id)).map((c) => c.id);
                startPlay(ids);
              }}
              onClearSelection={() => setSelected(EMPTY)}
              onDraw={draw}
            />
            {/* Space kept even when it's not your turn, so the table doesn't jump every turn. */}
            <div aria-hidden={!isMyTurn} className={cn("h-4", !isMyTurn && "invisible")}>
              {isMyTurn && <TurnBar />}
            </div>
          </div>
          {self.inRound && self.place === null && !self.isEliminated && (
            <Buzzer
              enabled={canCall}
              urgent={self.isCatchable}
              safe={self.hasCalled}
              onPress={() => send({ type: "call" })}
            />
          )}
        </div>
        {self.inRound && (
          <Hand
            cards={hand}
            playable={playable}
            highlight={isMyTurn}
            selected={selected}
            raised={raised}
            drawnCardId={table.drawnCardId}
            onTap={onTap}
          />
        )}
      </div>

      <AnimatePresence>
        {(wildFor || (isMyTurn && table.awaitingColor)) && (
          <ColorPicker
            colors={colorsOf(table.side ?? "light")}
            title={!wildFor && table.pendingColor ? "Color Roulette!" : undefined}
            hint={!wildFor && table.pendingColor ? "Pick a color: you'll draw until it comes up." : undefined}
            onPick={(color) => (wildFor ? play(wildFor, color) : send({ type: "chooseColor", color }))}
            onCancel={wildFor ? () => setWildFor(null) : undefined}
          />
        )}
        {swapFor && (
          <SwapPicker
            players={swapTargets}
            onPick={(targetId) => play(swapFor, undefined, targetId)}
            onCancel={() => setSwapFor(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** What's going on, and the buttons for your turn. */
function Status({
  selectedCount,
  hasRaised,
  onPlaySelected,
  onClearSelection,
  onDraw,
}: {
  selectedCount: number;
  hasRaised: boolean;
  onPlaySelected: () => void;
  onClearSelection: () => void;
  onDraw: () => void;
}) {
  const { room, self, send, isMyTurn } = useRoom();
  const table = room.table!;
  const turnName = table.turnId ? playerName(room, table.turnId) : "";

  let text: string;
  let actions: ReactNode = null;
  if (!self.inRound) {
    text = "You'll be dealt in next round. Enjoy the show!";
  } else if (self.place !== null) {
    text = `You finished ${placeLabel(self.place)}! 🎉 Watching the rest…`;
  } else if (self.isEliminated) {
    text = "No mercy! You hit 25 cards and you're out this round.";
  } else if (!table.turnId) {
    text = "…"; // Our play is on its way to the server.
  } else if (!isMyTurn) {
    text = table.pendingColor
      ? table.awaitingColor
        ? `${turnName} spins the Color Roulette…`
        : `${turnName} draws until they get ${table.color}…`
      : table.pendingDraw > 0
        ? `${turnName} faces +${table.pendingDraw}…`
        : `${turnName}'s turn`;
  } else if (table.awaitingColor) {
    text = table.pendingColor
      ? "Color Roulette! Pick a color, then draw until it comes up."
      : "The top card is a Wild: pick its color.";
  } else if (selectedCount > 0) {
    text = `${selectedCount} card${selectedCount === 1 ? "" : "s"} selected`;
    actions = (
      <>
        <Button size="sm" onClick={onPlaySelected}>
          Play {selectedCount}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClearSelection}>
          Cancel
        </Button>
      </>
    );
  } else if (table.challenge) {
    // The question and its buttons are in the `ChallengePrompt` over the piles.
    text = `${playerName(room, table.challenge.playerId)} hit you with a Wild +4!`;
  } else if (table.pendingColor) {
    text = `Draw until you get ${table.color}!`;
    actions = (
      <Button size="sm" variant="accent" onClick={onDraw}>
        Take it
      </Button>
    );
  } else if (table.pendingDraw > 0) {
    text =
      room.settings.mode === "noMercy"
        ? "Stack an equal or bigger draw, or take the hit!"
        : "Stack it, or take the hit!";
    actions = (
      <Button size="sm" variant="accent" onClick={onDraw}>
        Take +{table.pendingDraw}
      </Button>
    );
  } else if (table.drawnCardId) {
    text = "Play the card you drew, or keep it.";
    actions = (
      <Button size="sm" variant="secondary" onClick={() => send({ type: "pass" })}>
        Keep it
      </Button>
    );
  } else {
    text =
      room.settings.mode === "noMercy"
        ? "Your turn! Play a card, or draw until you can."
        : "Your turn! Play a card or draw.";
    actions = (
      <Button size="sm" variant="secondary" onClick={onDraw}>
        Draw
      </Button>
    );
  }

  // A lifted card: say how to play it, but keep the turn's buttons (Draw, Take +2…).
  if (hasRaised && isMyTurn && selectedCount === 0 && !table.awaitingColor && !table.challenge) {
    text = "Tap the card again to play it.";
  }

  return (
    // One fixed-height row (text up to two lines, buttons beside it), so the table above doesn't
    // jump when it's your turn and the buttons show up.
    <div className="flex h-10 items-center gap-x-3">
      <p
        className={cn(
          "line-clamp-2 min-w-0 flex-1 leading-tight",
          isMyTurn
            ? "font-display text-[15px] font-extrabold text-sun sm:text-base"
            : "text-sm font-semibold text-white/70",
        )}
      >
        {text}
      </p>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  );
}

/**
 * Whichever round clock is running: the game timer (everyone placed by hand value), the
 * elimination clock (lowest hand takes the next place) or, once a round of 3+ is down to two, the
 * showdown (highest hand loses).
 */
function RoundClock() {
  const { room } = useRoom();
  const showdown = room.showdown !== null;
  const timer = room.gameTimer ?? room.showdown ?? room.roundTimer;
  const { seconds } = useCountdown(timer);
  if (!timer) return null;
  const urgent = seconds <= 10;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const [name, rule] = room.gameTimer
    ? ["Game timer", "lowest hand wins"]
    : showdown
      ? ["Showdown", "highest hand loses"]
      : ["Round timer", "lowest hand goes out"];
  return (
    <div
      role="timer"
      aria-label={`${name}: ${seconds} seconds left, then the ${rule}`}
      className={cn(
        "absolute top-1 left-1/2 z-10 flex -translate-x-1/2 animate-pop-in items-center gap-2 rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap shadow-lg ring-1",
        urgent ? "animate-shake bg-coral text-white ring-white/30" : "bg-felt-800/95 text-white/85 ring-white/10",
      )}
    >
      <span aria-hidden>{showdown ? "⚔️" : room.gameTimer ? "⏳" : "⏱️"}</span>
      {showdown && <span className="font-display tracking-wide uppercase">Showdown</span>}
      <span className="font-mono tabular-nums">{clock}</span>
      <span className={cn("hidden text-xs font-semibold sm:inline", urgent ? "text-white/85" : "text-white/50")}>
        {rule}
      </span>
    </div>
  );
}

function TurnBar() {
  const { room } = useRoom();
  const { progress, seconds } = useCountdown(room.timer);
  if (!room.timer) return null;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className={
            progress < 0.25
              ? "h-full bg-coral transition-[width] duration-1000 ease-linear"
              : "h-full bg-sun transition-[width] duration-1000 ease-linear"
          }
          style={{ width: `${progress * 100}%` }}
        />
      </div>
      <span className="w-6 text-right text-xs font-bold text-white/60 tabular-nums">{seconds}</span>
    </div>
  );
}
