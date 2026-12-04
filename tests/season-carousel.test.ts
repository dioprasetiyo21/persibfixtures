import assert from 'node:assert/strict'
import { test } from 'node:test'

const carousel = require('../lib/season-carousel') as typeof import('../lib/season-carousel')

test('the statistics carousel exposes exactly three ordered pages', () => {
  assert.deepEqual(carousel.SEASON_STATS_PAGES, ['scorers', 'goals', 'results'])
})

test('page indexes clamp to the carousel bounds', () => {
  assert.equal(carousel.clampSeasonStatsPage(-3), 0)
  assert.equal(carousel.clampSeasonStatsPage(0), 0)
  assert.equal(carousel.clampSeasonStatsPage(2), 2)
  assert.equal(carousel.clampSeasonStatsPage(99), 2)
  assert.equal(carousel.clampSeasonStatsPage(Number.NaN), 0)
})

test('keyboard steps wrap in both directions', () => {
  assert.equal(carousel.stepSeasonStatsPage(0, 1), 1)
  assert.equal(carousel.stepSeasonStatsPage(1, 1), 2)
  assert.equal(carousel.stepSeasonStatsPage(2, 1), 0)
  assert.equal(carousel.stepSeasonStatsPage(0, -1), 2)
  assert.equal(carousel.stepSeasonStatsPage(2, -1), 1)
})

test('dot navigation maps directly to its page and clamps bad input', () => {
  assert.equal(carousel.clampSeasonStatsPage(0), 0)
  assert.equal(carousel.clampSeasonStatsPage(1), 1)
  assert.equal(carousel.clampSeasonStatsPage(2), 2)
  assert.equal(carousel.clampSeasonStatsPage(5), 2)
})

test('a horizontal swipe advances one page in the gesture direction', () => {
  assert.equal(carousel.seasonStatsPageAfterSwipe(0, -80), 1)
  assert.equal(carousel.seasonStatsPageAfterSwipe(1, -80), 2)
  assert.equal(carousel.seasonStatsPageAfterSwipe(2, 80), 1)
  assert.equal(carousel.seasonStatsPageAfterSwipe(1, 80), 0)
})

test('small or vertical scroll gestures do not change the page', () => {
  assert.equal(carousel.seasonStatsPageAfterSwipe(1, 10), 1)
  assert.equal(carousel.seasonStatsPageAfterSwipe(1, -40), 1)
  assert.equal(carousel.seasonStatsPageAfterSwipe(1, Number.NaN), 1)
})

test('swiping past either end stays on the first or last page', () => {
  assert.equal(carousel.seasonStatsPageAfterSwipe(0, 80), 0)
  assert.equal(carousel.seasonStatsPageAfterSwipe(2, -80), 2)
})
