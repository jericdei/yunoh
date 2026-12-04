/**
 * Soft color glows behind every page.
 *
 * Painted once as static radial gradients: no `filter: blur()` and no animation. Animated,
 * blurred, viewport-sized layers make the GPU recomposite (and re-blur everything with a
 * backdrop filter above them) on every frame, 120 times a second on ProMotion phones, which
 * heats phones up and drains the battery.
 */
export function Backdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_45%,#14483a_0%,#0a2620_45%,#05130f_85%)]"
    >
      {/* Felt grain and a warm lamp glow over the table. */}
      <div className="absolute inset-0 bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.018)_0_2px,transparent_2px_5px)]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(255,201,60,0.10),transparent_45%),radial-gradient(circle_at_100%_100%,rgba(255,93,93,0.08),transparent_45%)]" />
    </div>
  );
}
