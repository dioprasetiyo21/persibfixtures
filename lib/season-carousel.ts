/**
 * Pure carousel state for the Season Statistics card.
 *
 * Keeping the page order, clamping and swipe maths here makes the interaction
 * testable without a DOM and keeps the component free of ad-hoc index logic.
 */
export const SEASON_STATS_PAGES = ['scorers', 'goals', 'results'] as const

export type SeasonStatsPage = (typeof SEASON_STATS_PAGES)[number]

export const SEASON_STATS_SWIPE_THRESHOLD = 40

export function clampSeasonStatsPage(page: number): number {
  if (!Number.isFinite(page)) return 0
  return Math.min(Math.max(Math.trunc(page), 0), SEASON_STATS_PAGES.length - 1)
}

/** Keyboard-style step that wraps at both ends. */
export function stepSeasonStatsPage(page: number, direction: -1 | 1): number {
  const current = clampSeasonStatsPage(page)
  return (current + direction + SEASON_STATS_PAGES.length) % SEASON_STATS_PAGES.length
}

/**
 * A horizontal swipe advances one page in the gesture direction and stops at
 * the first/last page. Small or mostly vertical gestures leave the page alone.
 */
export function seasonStatsPageAfterSwipe(
  page: number,
  deltaX: number,
  threshold = SEASON_STATS_SWIPE_THRESHOLD,
): number {
  const current = clampSeasonStatsPage(page)
  if (!Number.isFinite(deltaX) || Math.abs(deltaX) <= threshold) return current
  return clampSeasonStatsPage(current + (deltaX < 0 ? 1 : -1))
}
