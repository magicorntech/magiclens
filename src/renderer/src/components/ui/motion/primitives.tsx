/**
 * Motion primitives, modelled on animate-ui (https://animate-ui.com) but written against antd +
 * plain CSS instead of Tailwind/shadcn. The springs are animate-ui's defaults, so the feel matches
 * the reference; everything respects prefers-reduced-motion and stays off hot paths (no per-row
 * or per-frame React state).
 */
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'framer-motion'
import type { ReactNode } from 'react'

/** animate-ui Tabs/Highlight default. */
export const TAB_SPRING: Transition = { type: 'spring', stiffness: 300, damping: 30 }
/** animate-ui SlidingNumber default digit roller. */
const DIGIT_SPRING: Transition = { type: 'spring', stiffness: 200, damping: 20, mass: 0.4 }
/** Strong ease-out used for UI enter/exit (fast start, soft landing). */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const

/**
 * Sliding active-tab indicator. Render it inside the active tab only; framer-motion's shared
 * layout animation moves it from the previous tab. Scope sibling tab bars with <LayoutGroup id>.
 */
export function TabIndicator({
  layoutId,
  variant
}: {
  layoutId: string
  variant: 'underline' | 'topline' | 'fill'
}): React.JSX.Element {
  const reduce = useReducedMotion()
  return (
    <motion.span
      layoutId={reduce ? undefined : layoutId}
      className={`ml-tab-indicator ml-tab-indicator--${variant}`}
      transition={TAB_SPRING}
      aria-hidden
    />
  )
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

function DigitReel({ digit }: { digit: number }): React.JSX.Element {
  return (
    <span className="ml-sliding-number__digit" aria-hidden>
      <motion.span
        className="ml-sliding-number__reel"
        initial={{ y: '0%' }}
        animate={{ y: `${-digit * 10}%` }}
        transition={DIGIT_SPRING}
      >
        {DIGITS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </motion.span>
    </span>
  )
}

/** Odometer-style number (animate-ui SlidingNumber): each digit rolls to its new value. */
export function SlidingNumber({ value }: { value: number }): React.JSX.Element {
  const reduce = useReducedMotion()
  const text = Math.round(value).toLocaleString()
  if (reduce) return <span className="ml-sliding-number">{text}</span>
  const chars = [...text]
  return (
    <span className="ml-sliding-number" role="text" aria-label={text}>
      {chars.map((ch, i) => {
        // Key by position from the right so the units digit keeps its reel when the number
        // gains or loses a digit — only the new leading digit rolls in.
        const slot = chars.length - i
        return /\d/.test(ch) ? (
          <DigitReel key={`d${slot}`} digit={Number(ch)} />
        ) : (
          <span key={`s${slot}`} aria-hidden>
            {ch}
          </span>
        )
      })}
    </span>
  )
}

/**
 * Cross-fades two icons with a scale + blur morph instead of a hard swap. `iconKey` identifies
 * the icon being shown; the change of key is what plays the morph.
 */
export function MorphIcon({ iconKey, children }: { iconKey: string; children: ReactNode }): React.JSX.Element {
  const reduce = useReducedMotion()
  if (reduce) return <span className="ml-morph-icon">{children}</span>
  return (
    <span className="ml-morph-icon">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={iconKey}
          className="ml-morph-icon__item"
          initial={{ opacity: 0, scale: 0.25, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, scale: 0.25, filter: 'blur(4px)' }}
          transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

/**
 * Swaps content with a short slide whose direction follows the navigation order: going to a
 * later item slides up, going back slides down (animate-ui "slide direction" pattern).
 */
export function DirectionalSwap({
  swapKey,
  direction,
  axis = 'y',
  children
}: {
  swapKey: string
  direction: 1 | -1
  axis?: 'x' | 'y'
  children: ReactNode
}): React.JSX.Element {
  const reduce = useReducedMotion()
  if (reduce) return <>{children}</>
  const offset = 14
  return (
    <AnimatePresence mode="popLayout" initial={false} custom={direction}>
      <motion.div
        key={swapKey}
        className="ml-directional-swap"
        custom={direction}
        variants={{
          enter: (d: number) => ({ opacity: 0, [axis]: d * offset }),
          center: { opacity: 1, [axis]: 0 },
          exit: (d: number) => ({ opacity: 0, [axis]: -d * offset * 0.6 })
        }}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{ duration: 0.2, ease: EASE_OUT }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}
