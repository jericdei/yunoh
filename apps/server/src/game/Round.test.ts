import { describe, expect, test } from "bun:test";
import {
  type Card,
  type CardColor,
  type CardKind,
  cardPoints,
  createFlipDeck,
  createNoMercyDeck,
  type GameEvent,
  HAND_SIZE,
  type HouseRules,
} from "@yunoh/shared";
import { Round } from "./Round";

let nextId = 0;
const card = (kind: CardKind, color: CardColor | null = null, value: number | null = null): Card => ({
  id: `t${nextId++}`,
  kind,
  color,
  value,
});
const num = (color: CardColor, value: number) => card("number", color, value);
const filler = (count: number, color: CardColor = "green") =>
  Array.from({ length: count }, (_, i) => num(color, (i % 9) + 1));

const RULES: HouseRules = { mode: "classic", stackDrawTwo: true, stackDrawFour: true, multiDrop: false };

/**
 * Builds a round with exact hands. Hands shorter than 7 are padded with green cards; `first` is
 * the starting card and `draws` are the next cards drawn, in order. Dealer is the last seat, so
 * the first seat starts.
 */
function setup({
  hands,
  first = num("red", 5),
  draws = [],
  rules = RULES,
}: {
  hands: Card[][];
  first?: Card;
  draws?: Card[];
  rules?: Partial<HouseRules>;
}) {
  const seats = hands.map((_, i) => `p${i}`);
  const full = hands.map((hand) => [...hand, ...filler(HAND_SIZE - hand.length)]);
  const dealOrder: Card[] = [];
  for (let i = 0; i < HAND_SIZE; i++) for (const hand of full) dealOrder.push(hand[i]!);
  const popOrder = [...dealOrder, first, ...draws, ...filler(30, "yellow")];
  const events: GameEvent[] = [];
  const round = new Round({
    seats,
    dealerId: seats.at(-1)!,
    rules: { ...RULES, ...rules },
    deck: popOrder.reverse(),
    onEvent: (event) => events.push(event),
    random: () => 0,
  });
  return { round, events };
}

/** Shrinks a hand to exactly these cards (for end-game scenarios). */
function setHand(round: Round, id: string, cards: Card[]) {
  round.hands.set(id, cards);
}

describe("dealing", () => {
  test("deals seven cards each and starts left of the dealer", () => {
    const { round } = setup({ hands: [[], [], []] });
    expect(round.handOf("p0")).toHaveLength(7);
    expect(round.handOf("p2")).toHaveLength(7);
    expect(round.current).toBe("p0");
    expect(round.color).toBe("red");
  });

  test("big tables play with two decks, so 20 players still leave a draw pile", () => {
    const seats = Array.from({ length: 20 }, (_, i) => `p${i}`);
    const round = new Round({ seats, dealerId: "p19", rules: RULES });
    // At least 7 each: a starting +2 makes the first player draw two more.
    for (const id of seats) expect(round.handOf(id).length).toBeGreaterThanOrEqual(HAND_SIZE);
    const all = [...seats.flatMap((id) => round.handOf(id)), ...round.visibleDiscard];
    // 216 cards, 140 dealt: about 75 left after the starting card(s).
    expect(round.drawPileCount).toBeGreaterThan(60);
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
  });

  test("a starting skip skips the first player", () => {
    const { round } = setup({ hands: [[], [], []], first: card("skip", "blue") });
    expect(round.current).toBe("p1");
  });

  test("a starting +2 makes the first player draw two and lose their turn", () => {
    const { round } = setup({ hands: [[], [], []], first: card("draw2", "blue") });
    expect(round.handOf("p0")).toHaveLength(9);
    expect(round.current).toBe("p1");
  });

  test("a starting reverse lets the dealer go first, to the right", () => {
    const { round } = setup({ hands: [[], [], []], first: card("reverse", "blue") });
    expect(round.direction).toBe(-1);
    expect(round.current).toBe("p1");
  });

  test("a starting wild lets the first player pick the color", () => {
    const { round } = setup({ hands: [[num("blue", 3)], []], first: card("wild") });
    expect(round.awaitingColor).toBe(true);
    expect(round.play("p0", [round.handOf("p0")[0]!.id]).ok).toBe(false);
    expect(round.chooseColor("p0", "blue").ok).toBe(true);
    expect(round.play("p0", [round.handOf("p0")[0]!.id]).ok).toBe(true);
  });

  test("a Wild +4 never starts the round", () => {
    const { round } = setup({ hands: [[], []], first: card("wild4") });
    expect(round.top.kind).not.toBe("wild4");
  });
});

describe("playing cards", () => {
  test("matches by color or number, and passes the turn", () => {
    const red = num("red", 9);
    const blue5 = num("blue", 5);
    const blue7 = num("blue", 7);
    const { round } = setup({ hands: [[red, blue7], [blue5]] });
    expect(round.play("p0", [blue7.id]).ok).toBe(false);
    expect(round.play("p0", [red.id]).ok).toBe(true);
    expect(round.current).toBe("p1");
    expect(round.play("p1", [blue5.id]).ok).toBe(false);
  });

  test("only the current player can play", () => {
    const red = num("red", 1);
    const { round } = setup({ hands: [[], [red]] });
    expect(round.play("p1", [red.id])).toEqual({ ok: false, error: "It's not your turn." });
  });

  test("skip skips the next player", () => {
    const skip = card("skip", "red");
    const { round, events } = setup({ hands: [[skip], [], []] });
    round.play("p0", [skip.id]);
    expect(round.current).toBe("p2");
    expect(events).toContainEqual({ kind: "skip", playerId: "p1" });
  });

  test("reverse flips direction, and acts as a skip with two players", () => {
    const reverse = card("reverse", "red");
    const three = setup({ hands: [[reverse], [], []] });
    three.round.play("p0", [reverse.id]);
    expect(three.round.current).toBe("p2");

    const reverse2 = card("reverse", "red");
    const two = setup({ hands: [[reverse2], []] });
    two.round.play("p0", [reverse2.id]);
    expect(two.round.current).toBe("p0");
  });

  test("wild cards need a color and set it", () => {
    const wild = card("wild");
    const { round } = setup({ hands: [[wild], []] });
    expect(round.play("p0", [wild.id]).ok).toBe(false);
    expect(round.play("p0", [wild.id], "green").ok).toBe(true);
    expect(round.color).toBe("green");
  });
});

describe("drawing", () => {
  test("a playable drawn card can be played or kept", () => {
    const drawn = num("red", 2);
    const { round } = setup({ hands: [[], []], draws: [drawn] });
    round.draw("p0");
    expect(round.drawnCardId).toBe(drawn.id);
    expect(round.current).toBe("p0");
    const other = round.handOf("p0")[0]!;
    expect(round.play("p0", [other.id]).ok).toBe(false);
    expect(round.pass("p0").ok).toBe(true);
    expect(round.current).toBe("p1");
  });

  test("an unplayable drawn card ends the turn", () => {
    const { round } = setup({ hands: [[], []], draws: [num("blue", 2)] });
    round.draw("p0");
    expect(round.current).toBe("p1");
    expect(round.handOf("p0")).toHaveLength(8);
  });

  test("reshuffles the discards when the draw pile runs out", () => {
    const a = num("red", 1);
    const { round, events } = setup({ hands: [[a], []] });
    round.play("p0", [a.id]); // Two cards on the discard pile now.
    for (let i = 0; i < 100 && !events.some((e) => e.kind === "shuffle"); i++) {
      const id = round.current!;
      if (round.drawnCardId) round.pass(id);
      else round.draw(id);
    }
    expect(events.some((e) => e.kind === "shuffle")).toBe(true);
    expect(round.top.id).toBe(a.id);
  });
});

describe("draw penalties and stacking", () => {
  test("+2 makes the next player draw two and lose their turn", () => {
    const draw2 = card("draw2", "red");
    const { round } = setup({ hands: [[draw2], [], []], rules: { stackDrawTwo: false } });
    round.play("p0", [draw2.id]);
    expect(round.pendingDraw).toBe(2);
    round.draw("p1");
    expect(round.handOf("p1")).toHaveLength(9);
    expect(round.current).toBe("p2");
  });

  test("+2 stacks on +2 and the total moves on", () => {
    const a = card("draw2", "red");
    const b = card("draw2", "blue");
    const { round } = setup({ hands: [[a], [b], []] });
    round.play("p0", [a.id]);
    expect(round.play("p1", [b.id]).ok).toBe(true);
    expect(round.pendingDraw).toBe(4);
    round.draw("p2");
    expect(round.handOf("p2")).toHaveLength(11);
  });

  test("+2 can't be stacked when the house rule is off", () => {
    const a = card("draw2", "red");
    const b = card("draw2", "blue");
    const { round } = setup({ hands: [[a], [b]], rules: { stackDrawTwo: false } });
    round.play("p0", [a.id]);
    expect(round.play("p1", [b.id]).ok).toBe(false);
  });

  test("+2 never goes on a +4", () => {
    const wild4 = card("wild4");
    const draw2 = card("draw2", "red");
    const { round } = setup({ hands: [[wild4], [draw2]] });
    round.play("p0", [wild4.id], "red");
    expect(round.play("p1", [draw2.id]).ok).toBe(false);
  });

  test("+4 stacks on +4 and on a +2 chain", () => {
    const draw2 = card("draw2", "red");
    const a = card("wild4");
    const b = card("wild4");
    const { round } = setup({ hands: [[draw2], [a], [b], []] });
    round.play("p0", [draw2.id]);
    expect(round.play("p1", [a.id], "blue").ok).toBe(true);
    expect(round.play("p2", [b.id], "green").ok).toBe(true);
    expect(round.pendingDraw).toBe(10);
  });

  test("+4 can't be stacked when the house rule is off", () => {
    const a = card("wild4");
    const b = card("wild4");
    const { round } = setup({ hands: [[a], [b]], rules: { stackDrawFour: false } });
    round.play("p0", [a.id], "blue");
    expect(round.play("p1", [b.id], "blue").ok).toBe(false);
  });

  test("while a penalty is pending, ordinary cards can't be played", () => {
    const draw2 = card("draw2", "red");
    const red = num("red", 3);
    const { round } = setup({ hands: [[draw2], [red]] });
    round.play("p0", [draw2.id]);
    expect(round.play("p1", [red.id]).ok).toBe(false);
  });
});

describe("challenging a Wild +4", () => {
  test("an illegal +4 makes its player draw four and the challenger plays on", () => {
    const wild4 = card("wild4");
    const red = num("red", 1); // p0 still held red, the active color.
    const { round, events } = setup({ hands: [[wild4, red], []] });
    round.play("p0", [wild4.id], "blue");
    // The question: was p0 holding red, the color before the +4 (not blue, the one picked)?
    expect(round.challengeFor("p1")).toEqual({ playerId: "p0", color: "red", kind: "wild4" });
    expect(round.challengeFor("p0")).toBeNull();
    round.challenge("p1");
    expect(round.handOf("p0")).toHaveLength(10);
    expect(round.handOf("p1")).toHaveLength(7);
    expect(round.current).toBe("p1");
    expect(events).toContainEqual({
      kind: "challenge",
      challengerId: "p1",
      targetId: "p0",
      success: true,
      card: "wild4",
    });
  });

  test("a legal +4 makes the challenger draw six", () => {
    const wild4 = card("wild4");
    const { round } = setup({ hands: [[wild4], [], []] });
    round.play("p0", [wild4.id], "blue");
    round.challenge("p1");
    expect(round.handOf("p1")).toHaveLength(13);
    expect(round.current).toBe("p2");
  });

  test("a stacked +4 can't be challenged", () => {
    const a = card("wild4");
    const b = card("wild4");
    const { round } = setup({ hands: [[a], [b], []] });
    round.play("p0", [a.id], "blue");
    round.play("p1", [b.id], "blue");
    expect(round.canChallenge("p2")).toBe(false);
    expect(round.challengeFor("p2")).toBeNull();
  });
});

describe("multi-drop", () => {
  test("identical number cards can be dropped together", () => {
    const a = num("red", 7);
    const b = num("red", 7);
    const { round } = setup({ hands: [[a, b], []], rules: { multiDrop: true } });
    expect(round.play("p0", [a.id, b.id]).ok).toBe(true);
    expect(round.handOf("p0")).toHaveLength(5);
  });

  test("not when the rule is off, nor for different cards", () => {
    const a = num("red", 7);
    const b = num("red", 7);
    const c = num("red", 8);
    const off = setup({ hands: [[a, b], []] });
    expect(off.round.play("p0", [a.id, b.id]).ok).toBe(false);
    const mixed = setup({ hands: [[a, c], []], rules: { multiDrop: true } });
    expect(mixed.round.play("p0", [a.id, c.id]).ok).toBe(false);
  });
});

describe("the buzzer", () => {
  test("calling before playing the next-to-last card keeps you safe", () => {
    const a = num("red", 1);
    const b = num("red", 2);
    const { round } = setup({ hands: [[], []] });
    setHand(round, "p0", [a, b]);
    expect(round.call("p0").ok).toBe(true);
    round.play("p0", [a.id]);
    expect(round.catchable.has("p0")).toBe(false);
    expect(round.catch("p1", "p0").ok).toBe(false);
  });

  test("forgetting to call lets anyone still playing catch you for two cards", () => {
    const a = num("red", 1);
    const b = num("red", 2);
    const { round, events } = setup({ hands: [[], [], []] });
    setHand(round, "p0", [a, b]);
    round.play("p0", [a.id]);
    expect(round.catchable.has("p0")).toBe(true);
    expect(round.catch("p2", "p0").ok).toBe(true);
    expect(round.handOf("p0")).toHaveLength(3);
    expect(events).toContainEqual({ kind: "caught", playerId: "p0", byId: "p2" });
    expect(round.catch("p1", "p0").ok).toBe(false);
  });

  test("a late call still saves you if nobody caught you yet", () => {
    const a = num("red", 1);
    const b = num("red", 2);
    const { round } = setup({ hands: [[], []] });
    setHand(round, "p0", [a, b]);
    round.play("p0", [a.id]);
    expect(round.call("p0").ok).toBe(true);
    expect(round.catch("p1", "p0").ok).toBe(false);
  });

  test("you're safe again once your next turn starts", () => {
    const a = num("red", 1);
    const b = num("red", 2);
    const { round } = setup({ hands: [[], []], draws: [num("blue", 9)] });
    setHand(round, "p0", [a, b]);
    round.play("p0", [a.id]);
    round.draw("p1"); // Unplayable: back to p0.
    expect(round.current).toBe("p0");
    expect(round.catch("p1", "p0").ok).toBe(false);
  });

  test("can't call with a big hand", () => {
    const { round } = setup({ hands: [[], []] });
    expect(round.call("p0").ok).toBe(false);
  });

  test("can't call when it isn't your turn", () => {
    const { round } = setup({ hands: [[], []] });
    setHand(round, "p1", [num("red", 1), num("red", 2)]);
    expect(round.current).toBe("p0");
    expect(round.call("p1").ok).toBe(false);
  });

  test("can't call with two cards when neither can be played", () => {
    const { round } = setup({ hands: [[], []] });
    setHand(round, "p0", [num("blue", 1), num("green", 2)]);
    expect(round.call("p0").ok).toBe(false);
  });

  test("after drawing, only the drawn card counts", () => {
    const drawn = num("red", 7);
    const { round } = setup({ hands: [[], []], draws: [drawn] });
    setHand(round, "p0", [num("blue", 1)]);
    round.draw("p0");
    expect(round.drawnCardId).toBe(drawn.id);
    expect(round.call("p0").ok).toBe(true);
  });

  test("drop doubles: three cards with a playable identical pair", () => {
    const a = num("red", 3);
    const b = num("red", 3);
    const off = setup({ hands: [[], []] });
    setHand(off.round, "p0", [a, b, num("blue", 9)]);
    expect(off.round.call("p0").ok).toBe(false);
    const on = setup({ hands: [[], []], rules: { multiDrop: true } });
    setHand(on.round, "p0", [a, b, num("blue", 9)]);
    expect(on.round.call("p0").ok).toBe(true);
  });
});

describe("the round clock", () => {
  test("time's up: the lowest hand wins, scores the others' cards, and the rest play on", () => {
    const { round, events } = setup({ hands: [[], [], []] });
    setHand(round, "p0", [num("blue", 9), card("wild")]); // 59 points
    setHand(round, "p1", [num("blue", 2), num("green", 3), num("yellow", 4)]); // 9 points
    setHand(round, "p2", [num("red", 8), num("red", 7)]); // 15 points
    expect(round.endByTime()).toBe("p1");
    expect(round.finished).toEqual(["p1"]);
    expect(round.points.get("p1")).toBe(74);
    expect(events).toContainEqual({ kind: "finish", playerId: "p1", place: 1 });
    expect(round.isOver).toBe(false);
    expect(round.activeIds).toEqual(["p0", "p2"]);
    expect(round.handOf("p1")).toEqual([]); // Out: no cards left to show.
  });

  test("with two left it ends the round", () => {
    const { round } = setup({ hands: [[], []] });
    setHand(round, "p0", [num("blue", 9)]);
    setHand(round, "p1", [num("blue", 2)]);
    expect(round.endByTime()).toBe("p1");
    expect(round.isOver).toBe(true);
  });

  test("if the winner was on turn, the next player goes", () => {
    const { round } = setup({ hands: [[], [], []] });
    setHand(round, "p0", [num("blue", 1)]);
    expect(round.current).toBe("p0");
    const seq = round.turnSeq;
    expect(round.endByTime()).toBe("p0");
    expect(round.current).toBe("p1");
    expect(round.turnSeq).toBe(seq + 1);
  });

  test("equal points: fewer cards wins, then whoever isn't on turn", () => {
    const { round } = setup({ hands: [[], []] });
    setHand(round, "p0", [num("blue", 2), num("green", 3)]);
    setHand(round, "p1", [num("blue", 5)]);
    expect(round.endByTime()).toBe("p1");

    const tie = setup({ hands: [[], []] });
    setHand(tie.round, "p0", [num("blue", 5)]);
    setHand(tie.round, "p1", [num("red", 5)]);
    expect(tie.round.current).toBe("p0");
    expect(tie.round.endByTime()).toBe("p1");
  });
});

describe("finishing and placements", () => {
  test("players drop out in order until one is left, scoring the cards others hold", () => {
    const last0 = num("red", 1);
    const last1 = num("red", 2);
    const { round, events } = setup({ hands: [[], [], []] });
    setHand(round, "p0", [last0]);
    round.called.add("p0");
    round.play("p0", [last0.id]);
    expect(events).toContainEqual({ kind: "finish", playerId: "p0", place: 1 });
    expect(round.current).toBe("p1");
    // p1 and p2 each hold 7 green cards (values 1..7 = 28 points).
    expect(round.points.get("p0")).toBe(56);

    setHand(round, "p1", [last1]);
    round.play("p1", [last1.id]);
    expect(round.finished).toEqual(["p0", "p1"]);
    expect(round.isOver).toBe(true);
    expect(round.activeIds).toEqual(["p2"]);
    expect(round.points.get("p1")).toBe(28);
  });

  test("a finishing +2 still hits the next player", () => {
    const draw2 = card("draw2", "red");
    const { round } = setup({ hands: [[], [], []] });
    setHand(round, "p0", [draw2]);
    round.play("p0", [draw2.id]);
    expect(round.pendingDraw).toBe(2);
    expect(round.current).toBe("p1");
  });

  test("turns skip players who already finished", () => {
    const a = num("red", 1);
    const { round } = setup({ hands: [[], [], []], draws: [num("blue", 9), num("blue", 9)] });
    setHand(round, "p0", [a]);
    round.play("p0", [a.id]);
    round.draw("p1");
    round.draw("p2");
    expect(round.current).toBe("p1");
  });
});

describe("timeouts and leaving", () => {
  test("auto move draws, then keeps a playable card", () => {
    const { round } = setup({ hands: [[], []], draws: [num("red", 2)] });
    round.autoMove("p0");
    expect(round.handOf("p0")).toHaveLength(8);
    expect(round.current).toBe("p1");
  });

  test("auto move takes a pending penalty", () => {
    const draw2 = card("draw2", "red");
    const { round } = setup({ hands: [[draw2], [], []] });
    round.play("p0", [draw2.id]);
    round.autoMove("p1");
    expect(round.handOf("p1")).toHaveLength(9);
    expect(round.current).toBe("p2");
  });

  test("a player leaving on their turn passes it on", () => {
    const { round } = setup({ hands: [[], [], []] });
    round.remove("p0");
    expect(round.current).toBe("p1");
    expect(round.activeIds).toEqual(["p1", "p2"]);
  });

  test("the round ends when only one player is left", () => {
    const { round } = setup({ hands: [[], []] });
    round.remove("p1");
    expect(round.isOver).toBe(true);
    expect(round.current).toBeNull();
  });
});

describe("flip mode", () => {
  const FLIP = { mode: "flip" } as const;
  /** A double-sided card: `light` up, `dark` on the back. */
  const two = (light: Card, dark: Card): Card => ({ ...light, back: { ...frontFace(dark), dark: true } });
  const frontFace = ({ kind, color, value }: Card) => ({ kind, color, value });
  const dnum = (color: CardColor, value: number) => card("number", color, value);

  test("a Flip turns every card over and its other side sets the color", () => {
    const flip = two(card("flip", "red"), dnum("teal", 3));
    const held = two(num("blue", 2), dnum("pink", 7));
    const { round, events } = setup({ hands: [[flip], [held], []], rules: FLIP });
    expect(round.play("p0", [flip.id]).ok).toBe(true);
    expect(round.side).toBe("dark");
    expect(round.top).toMatchObject({ id: flip.id, kind: "number", color: "teal", value: 3 });
    expect(round.color).toBe("teal");
    expect(round.handOf("p1").find((c) => c.id === held.id)).toMatchObject({ color: "pink", value: 7 });
    expect(round.handOf("p1").find((c) => c.id === held.id)?.back).toMatchObject({ color: "blue", value: 2 });
    expect(round.current).toBe("p1");
    expect(events).toContainEqual({ kind: "flip", playerId: "p0", side: "dark" });
  });

  test("a Flip turning up a Wild lets the next player name a dark color", () => {
    const flip = two(card("flip", "red"), card("wild"));
    const { round } = setup({ hands: [[flip], [], []], rules: FLIP });
    round.play("p0", [flip.id]);
    expect(round.awaitingColor).toBe(true);
    expect(round.chooseColor("p1", "red").ok).toBe(false);
    expect(round.chooseColor("p1", "purple").ok).toBe(true);
    expect(round.color).toBe("purple");
  });

  test("Draw One makes the next player draw one and lose their turn", () => {
    const draw1 = card("draw1", "red");
    const { round } = setup({ hands: [[draw1], [], []], rules: FLIP });
    round.play("p0", [draw1.id]);
    expect(round.pendingDraw).toBe(1);
    round.draw("p1");
    expect(round.handOf("p1")).toHaveLength(8);
    expect(round.current).toBe("p2");
  });

  test("Skip Everyone gives the player another turn", () => {
    const skipAll = card("skipAll", "red");
    const { round, events } = setup({ hands: [[skipAll], [], []], rules: FLIP });
    round.play("p0", [skipAll.id]);
    expect(round.current).toBe("p0");
    expect(events.filter((e) => e.kind === "skip")).toHaveLength(2);
  });

  test("Wild Draw Color: the next player draws until they get the color, and can't stack", () => {
    const wildColor = card("wildColor");
    const another = card("wildColor");
    const draws = [dnum("pink", 1), dnum("teal", 2), dnum("orange", 3), dnum("pink", 4)];
    const { round } = setup({ hands: [[wildColor], [another], []], draws, rules: FLIP });
    round.side = "dark";
    round.color = "pink";
    expect(round.play("p0", [wildColor.id], "orange").ok).toBe(true);
    expect(round.pendingColor).toBe(true);
    expect(round.play("p1", [another.id], "pink").ok).toBe(false);
    round.draw("p1");
    expect(round.handOf("p1")).toHaveLength(10);
    expect(round.handOf("p1").at(-1)?.color).toBe("orange");
    expect(round.pendingColor).toBe(false);
    expect(round.current).toBe("p2");
  });

  test("Wild +2 can be challenged: a fair one costs the challenger four", () => {
    const wild2 = card("wild2");
    const { round } = setup({ hands: [[wild2], [], []], rules: FLIP });
    round.play("p0", [wild2.id], "blue");
    expect(round.challengeFor("p1")).toEqual({ playerId: "p0", color: "red", kind: "wild2" });
    round.challenge("p1");
    expect(round.handOf("p1")).toHaveLength(11);
    expect(round.current).toBe("p2");
  });

  test("Draw One stacks on Draw One, and Wild +2 on top (house rules)", () => {
    const a = card("draw1", "red");
    const b = card("draw1", "green");
    const c = card("wild2");
    const { round } = setup({ hands: [[a], [b], [c]], rules: FLIP });
    round.play("p0", [a.id]);
    expect(round.play("p1", [b.id]).ok).toBe(true);
    expect(round.play("p2", [c.id], "blue").ok).toBe(true);
    expect(round.pendingDraw).toBe(4);
  });

  test("flip scoring", () => {
    expect(cardPoints(card("draw1", "red"))).toBe(10);
    expect(cardPoints(card("skipAll", "teal"))).toBe(30);
    expect(cardPoints(card("wildColor"))).toBe(60);
    expect(cardPoints({ ...card("wild"), dark: true })).toBe(40);
    expect(cardPoints(card("wild"))).toBe(50);
  });

  test("the flip deck has 112 double-sided cards", () => {
    const deck = createFlipDeck(1, () => 0.5);
    expect(deck).toHaveLength(112);
    expect(deck.every((c) => c.back?.dark)).toBe(true);
    expect(deck.filter((c) => c.kind === "flip")).toHaveLength(8);
    expect(deck.filter((c) => c.back?.kind === "wildColor")).toHaveLength(4);
  });
});

describe("no mercy mode", () => {
  const NM = { mode: "noMercy" } as const;

  test("draw cards stack by value, whatever the color", () => {
    const plus2 = card("draw2", "red");
    const plus4 = card("draw4", "green");
    const plus2b = card("draw2", "red");
    const wild6 = card("wild6");
    const { round } = setup({ hands: [[plus2], [plus4, plus2b], [wild6]], rules: { ...NM, stackDrawTwo: false } });
    round.play("p0", [plus2.id]);
    expect(round.play("p1", [plus4.id]).ok).toBe(true);
    expect(round.play("p2", [wild6.id], "blue").ok).toBe(true);
    expect(round.pendingDraw).toBe(12);
    // A +2 can't go on a +6.
    expect(round.play("p0", [plus2b.id]).ok).toBe(false);
    expect(round.canChallenge("p0")).toBe(false);
  });

  test("Wild Reverse +4 turns play around and hits the player before", () => {
    const wr4 = card("wildReverse4");
    const { round } = setup({ hands: [[], [wr4], []], first: num("red", 5), rules: NM });
    round.draw("p0"); // p0 draws until playable (yellow fillers don't match red 5).
    if (round.current === "p0") round.pass("p0");
    expect(round.current).toBe("p1");
    round.play("p1", [wr4.id], "green");
    expect(round.direction).toBe(-1);
    expect(round.current).toBe("p0");
    expect(round.pendingDraw).toBe(4);
  });

  test("drawing keeps going until a card can be played", () => {
    const draws = [num("blue", 1), num("blue", 2), num("red", 9)];
    const { round } = setup({ hands: [[], []], draws, rules: NM });
    round.draw("p0");
    expect(round.handOf("p0")).toHaveLength(10);
    expect(round.drawnCardId).toBe(draws[2]!.id);
  });

  test("Discard All throws every card of its color", () => {
    const discardAll = card("discardAll", "red");
    const reds = [num("red", 1), num("red", 2)];
    const { round } = setup({ hands: [[discardAll, ...reds], []], rules: NM });
    round.play("p0", [discardAll.id]);
    expect(round.handOf("p0").some((c) => c.color === "red")).toBe(false);
    expect(round.handOf("p0")).toHaveLength(4);
    expect(round.top.id).toBe(discardAll.id);
  });

  test("a 7 swaps hands with the chosen player; a 0 passes every hand on", () => {
    const seven = num("red", 7);
    const zero = num("red", 0);
    const { round, events } = setup({ hands: [[seven], [], [zero]], rules: NM });
    const p2Before = round.handOf("p2").map((c) => c.id);
    expect(round.play("p0", [seven.id]).ok).toBe(false); // Who with?
    round.play("p0", [seven.id], undefined, "p2");
    expect(round.handOf("p0").map((c) => c.id)).toEqual(p2Before);
    expect(events).toContainEqual({ kind: "swap", playerId: "p0", targetId: "p2" });

    // p0 now holds the 0; play continues to p1, then p2.
    round.current = "p0";
    const before = new Map(
      ["p0", "p1", "p2"].map((id) => [id, round.handOf(id).filter((c) => c.id !== zero.id).length]),
    );
    round.color = "red";
    round.play("p0", [zero.id]);
    expect(round.handOf("p1")).toHaveLength(before.get("p0")!);
    expect(round.handOf("p2")).toHaveLength(before.get("p1")!);
  });

  test("Color Roulette: the next player picks a color and draws until it comes up", () => {
    const roulette = card("wildRoulette");
    const draws = [num("blue", 1), num("green", 2), num("yellow", 3)];
    const { round } = setup({ hands: [[roulette], [], []], draws, rules: NM });
    expect(round.play("p0", [roulette.id]).ok).toBe(true);
    expect(round.current).toBe("p1");
    expect(round.awaitingColor).toBe(true);
    round.chooseColor("p1", "yellow");
    expect(round.handOf("p1")).toHaveLength(10);
    expect(round.color).toBe("yellow");
    expect(round.current).toBe("p2");
  });

  test("25 cards knocks a player out, and they place last", () => {
    const wild10 = card("wild10");
    const wild10b = card("wild10");
    const { round, events } = setup({ hands: [[wild10, wild10b], [], []], rules: NM });
    round.play("p0", [wild10.id], "blue");
    round.draw("p1"); // 7 + 10 = 17.
    round.current = "p0";
    round.play("p0", [wild10b.id], "blue");
    round.draw("p1"); // 17 + 10 = 27: out.
    expect(round.isActive("p1")).toBe(false);
    expect(round.eliminated).toEqual(["p1"]);
    expect(round.handOf("p1")).toHaveLength(0);
    expect(events).toContainEqual({ kind: "mercy", playerId: "p1" });
    expect(round.current).toBe("p2");
  });

  test("the no mercy deck has 168 cards", () => {
    const deck = createNoMercyDeck();
    expect(deck).toHaveLength(168);
    expect(deck.filter((c) => c.kind === "wildRoulette")).toHaveLength(8);
    expect(deck.filter((c) => c.kind === "wild")).toHaveLength(0);
  });
});
