const COLORS = ["var(--color-sun)", "var(--color-coral)", "var(--color-mint)", "var(--color-ocean)", "#facc15"];
const PIECES = Array.from({ length: 40 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  delay: `${-((i * 0.53) % 3.2)}s`,
  duration: `${2.6 + ((i * 0.31) % 1.6)}s`,
  color: COLORS[i % COLORS.length],
  size: 6 + (i % 4) * 2,
}));

export function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      {PIECES.map((piece, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: static decorative list
          key={i}
          className="absolute top-0 animate-confetti rounded-sm"
          style={{
            left: piece.left,
            width: piece.size,
            height: piece.size * 1.6,
            backgroundColor: piece.color,
            animationDelay: piece.delay,
            animationDuration: piece.duration,
          }}
        />
      ))}
    </div>
  );
}
