import assert from 'node:assert/strict'
import { test } from 'node:test'

const animation = require('../lib/season-stats-animation') as typeof import('../lib/season-stats-animation')

test('the goal bars share the larger value as their scale', () => {
  assert.equal(animation.sharedScalePercent(38, 38), 100)
  assert.equal(animation.sharedScalePercent(16, 38), (16 / 38) * 100)
  assert.equal(animation.sharedScalePercent(0, 38), 0)
})

test('shared-scale percentages handle zero and invalid maxima safely', () => {
  assert.equal(animation.sharedScalePercent(0, 0), 0)
  assert.equal(animation.sharedScalePercent(5, 0), 0)
  assert.equal(animation.sharedScalePercent(Number.NaN, 38), 0)
  assert.equal(animation.sharedScalePercent(-4, 38), 0)
})

test('animated values start at zero, ease toward the target and end exactly', () => {
  assert.equal(animation.animatedValueAt(0, 9, 0, 650), 0)
  assert.equal(animation.animatedValueAt(0, 9, 650, 650), 9)
  assert.equal(animation.animatedValueAt(0, 9, 900, 650), 9)

  const midway = animation.animatedValueAt(0, 9, 325, 650)
  assert.ok(midway > 0 && midway < 9)
  assert.ok(animation.animatedValueAt(0, 9, 200, 650) < animation.animatedValueAt(0, 9, 500, 650))
})

test('each activation restarts at zero while reduced motion shows final values immediately', () => {
  assert.deepEqual(animation.planValueAnimation(9, true, false), {
    from: 0,
    to: 9,
    animate: true,
  })

  // Repeated navigation produces the same restart plan, never a partial one.
  assert.deepEqual(animation.planValueAnimation(9, true, false), {
    from: 0,
    to: 9,
    animate: true,
  })

  assert.deepEqual(animation.planValueAnimation(9, true, true), {
    from: 9,
    to: 9,
    animate: false,
  })
  assert.deepEqual(animation.planValueAnimation(9, false, false), {
    from: 9,
    to: 9,
    animate: false,
  })
  assert.deepEqual(animation.planValueAnimation(0, true, false), {
    from: 0,
    to: 0,
    animate: false,
  })
})

test('animations only run for the active page once the card is in view', () => {
  assert.equal(animation.isSeasonStatsAnimationActive(true, true), true)
  assert.equal(animation.isSeasonStatsAnimationActive(true, false), false)
  assert.equal(animation.isSeasonStatsAnimationActive(false, true), false)
  assert.equal(animation.isSeasonStatsAnimationActive(false, false), false)
})

test('goal difference formatting signs positive values and rounds safely', () => {
  assert.equal(animation.formatSignedNumber(22), '+22')
  assert.equal(animation.formatSignedNumber(0), '0')
  assert.equal(animation.formatSignedNumber(-4), '-4')
  assert.equal(animation.formatSignedNumber(21.6), '+22')
  assert.equal(animation.formatSignedNumber(Number.NaN), '0')
})

test('top scorer rows alternate their entrance direction', () => {
  assert.equal(animation.seasonRowEntrance(0), 'season-row-enter-left')
  assert.equal(animation.seasonRowEntrance(1), 'season-row-enter-right')
  assert.equal(animation.seasonRowEntrance(2), 'season-row-enter-left')
  assert.equal(animation.seasonRowEntrance(3), 'season-row-enter-right')
  assert.equal(animation.seasonRowEntrance(4), 'season-row-enter-left')
  assert.equal(animation.seasonRowEntrance(-2), 'season-row-enter-left')
  assert.equal(animation.seasonRowEntrance(Number.NaN), 'season-row-enter-left')
})

test('stagger delays grow per item and clamp invalid input', () => {
  assert.equal(animation.SEASON_ROW_STAGGER_MS, 70)
  assert.equal(animation.SEASON_RESULT_STAGGER_MS, 90)
  assert.equal(animation.seasonStaggerDelay(0, animation.SEASON_ROW_STAGGER_MS), 0)
  assert.equal(animation.seasonStaggerDelay(4, animation.SEASON_ROW_STAGGER_MS), 280)
  assert.equal(animation.seasonStaggerDelay(2, animation.SEASON_RESULT_STAGGER_MS), 180)
  assert.equal(animation.seasonStaggerDelay(-3, 70), 0)
  assert.equal(animation.seasonStaggerDelay(2, 0), 0)
  assert.equal(animation.seasonStaggerDelay(Number.NaN, 70), 0)
})
