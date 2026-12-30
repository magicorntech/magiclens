import './aiAssistant.css'

/** The keyframes that turn a ring layer's gradient (aiAssistant.css). */
const RING_TURN = 'ml-molly-ring-spin'

/**
 * Puts every turning ring in the document on one clock, the document's.
 * The rings turn in steps (see aiAssistant.css), and every step is a frame the window has to
 * compose. Rings that began in different frames, one switched on in Settings after the other,
 * step in different frames and ask for twice as many: 33% of a core where 20% would do.
 * All of them are moved, not just the one that began, because a pause (a window in the
 * background) shifts the start of those that were already turning. Only a running animation is
 * moved: setting the start time of a paused one would start it.
 */
export function alignRingClocks(root: Pick<Document, 'getAnimations'>): void {
  for (const animation of root.getAnimations()) {
    const turnsRing = (animation as Partial<CSSAnimation>).animationName === RING_TURN
    if (turnsRing && animation.playState === 'running') animation.startTime = 0
  }
}

/** A ring began to turn: it was switched on, or reduced motion was switched off. */
function onRingStart(): void {
  alignRingClocks(document)
}

/**
 * Molly's colour ring and the glow behind it, as the first children of the control they frame
 * (the Molly pill, the sidebar's Clusters / Sparks / Molly box). Two empty layers: the styles in
 * aiAssistant.css clip each to the host's shape and turn one gradient inside it by `transform`,
 * which the compositor animates without style or paint work on the main thread.
 */
export function MollyRing(): React.JSX.Element {
  return (
    <>
      <span className="ml-molly-layer ml-molly-layer--ring" aria-hidden="true" onAnimationStart={onRingStart} />
      <span className="ml-molly-layer ml-molly-layer--glow" aria-hidden="true" onAnimationStart={onRingStart} />
    </>
  )
}
