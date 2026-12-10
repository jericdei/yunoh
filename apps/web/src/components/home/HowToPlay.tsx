import { Panel, PanelTitle } from "@/components/ui/Panel";

const STEPS = [
  {
    emoji: "🎨",
    title: "Match the pile",
    text: "Play a card with the same color, number or symbol. Wilds go on anything.",
  },
  {
    emoji: "➕",
    title: "Make them draw",
    text: "+2 and +4 cards hit the next player. With stacking on, they can pass it along.",
  },
  {
    emoji: "🔔",
    title: "Hit the buzzer",
    text: "About to go down to one card? Press YUNOH! first. Forget, and anyone can tap you for +2.",
  },
  {
    emoji: "🏆",
    title: "Get out first",
    text: "Empty your hand to score the cards everyone else is still holding. Most points after the last round wins.",
  },
];

export function HowToPlay() {
  return (
    <Panel className="space-y-4 p-5 sm:p-6">
      <PanelTitle>How to play</PanelTitle>
      <ol className="grid gap-4 sm:grid-cols-2">
        {STEPS.map((step) => (
          <li key={step.title} className="flex gap-3">
            <span className="text-2xl">{step.emoji}</span>
            <div>
              <p className="font-display font-bold">{step.title}</p>
              <p className="text-sm text-white/60">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-xs text-white/40">
        Scoring: numbers count their face value, Skip/Reverse/+2 count 20, wilds count 50. Scores add up over the
        rounds; 👑 marks who's leading.
        <br />
        Flip mode: every card has a light and a dark side, and you can see the other side of everyone else's cards and
        of the draw pile. A Flip card turns everything over. Light side: +1, Wild +2. Dark side: +5, Skip Everyone (you
        go again), Wild Draw Color (draw until you get the color). Flip scoring: +1 10, Skip Everyone 30, wilds 40, Wild
        +2 50, Wild Draw Color 60.
        <br />
        No Mercy mode: stack any draw card of equal or higher value, draw until you can play, a 7 swaps hands with a
        player you pick and a 0 passes every hand on. Discard All throws every card of its color; Color Roulette makes
        the next player pick a color and draw until it comes up. Hold 25 cards and you're out of the round.
        <br />
        The <span className="rounded-full bg-white px-1 font-extrabold text-felt-950">D</span> marks the dealer: the
        player to their left starts the round, and the deal moves one seat to the left every round.
      </p>
    </Panel>
  );
}
