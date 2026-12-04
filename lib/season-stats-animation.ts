/**
 * Animation and shared-scale helpers for the Season Statistics pages.
 *
 * The maths is kept pure so the card can stay declarative and the behaviour
 * (easing, restart, reduced motion, bar scale) is testable without a DOM.
 */
export const SEASON_STATS_ANIMATION_MS = 650

export function easeOutCubic(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress))
  return 1 - Math.pow(1 - clamped, 3)
}

export function animatedValueAt(
  from: number,
  to: number,
  elapsed: number,
  duration: number,
): number {
  if (!Number.isFinite(duration) || duration <= 0) return to
  if (!Number.isFinite(elapsed) || elapsed >= duration) return to
  if (elapsed <= 0) return from
  return from + (to - from) * easeOutCubic(elapsed / duration)
}

export interface ValueAnimationPlan {
  from: number
  to: number
  animate: boolean
}

/**
 * Starting state for one activation. Every page entry restarts from zero,
 * unless reduced motion is requested, in which case the final value is shown
 * immediately.
 */
export function planValueAnimation(
  target: number,
  active: boolean,
  reducedMotion: boolean,
): ValueAnimationPlan {
  const to = Number.isFinite(target) ? target : 0
  if (!active || reducedMotion) return { from: to, to, animate: false }
  return { from: 0, to, animate: to !== 0 }
}

/** Only the active page animates, and only once the card is on screen. */
export function isSeasonStatsAnimationActive(pageActive: boolean, inView: boolean): boolean {
  return pageActive && inView
}

/** Both bars share the larger value as their 100% scale. */
export function sharedScalePercent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0
  return Math.min(100, Math.max(0, (value / max) * 100))
}

/** Goal difference is signed for positive values, e.g. 22 -> "+22". */
export function formatSignedNumber(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0)
  return rounded > 0 ? `+${rounded}` : String(rounded)
}

/** Stagger spacing for the five top-scorer rows, in milliseconds. */
export const SEASON_ROW_STAGGER_MS = 70

/** Stagger spacing for the three result cards, in milliseconds. */
export const SEASON_RESULT_STAGGER_MS = 90

export type SeasonRowEntrance = 'season-row-enter-left' | 'season-row-enter-right'

/**
 * Rows load in from alternating sides: even ranks from the left, odd ranks
 * from the right. The class itself is inert until the panel enables it with
 * `data-season-enter`, which keeps page-switch replay and reduced motion
 * behaviour in CSS.
 */
export function seasonRowEntrance(index: number): SeasonRowEntrance {
  const safeIndex = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0
  return safeIndex % 2 === 0 ? 'season-row-enter-left' : 'season-row-enter-right'
}

/** Delay in milliseconds for the nth item of a staggered entrance. */
export function seasonStaggerDelay(index: number, step: number): number {
  const safeStep = Number.isFinite(step) && step > 0 ? step : 0
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.trunc(index)) : 0
  return safeIndex * safeStep
}
