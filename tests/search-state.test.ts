import assert from 'node:assert/strict'
import { test } from 'node:test'

const validate = require('../lib/highlights/validate') as typeof import('../lib/highlights/validate')

test('searchState merge keeps the newest timestamps and ignores expired cooldowns', () => {
  const now = new Date('2026-01-02T00:00:00Z')
  const older = {
    lastSearchAt: '2026-01-01T00:00:00Z',
    quotaExhaustedUntil: '2026-01-01T12:00:00Z',
  }
  const newer = {
    lastSearchAt: '2026-01-01T10:00:00Z',
    quotaExhaustedUntil: '2026-01-02T12:00:00Z',
  }

  assert.equal(validate.searchStateChanged(older, newer, now), true)
  const merged = validate.mergeSearchStates(older, newer, now)
  assert.equal(merged.lastSearchAt, newer.lastSearchAt)
  assert.equal(merged.quotaExhaustedUntil, newer.quotaExhaustedUntil)
  assert.equal(validate.searchStateChanged(merged, newer, now), false)

  const replayed = validate.mergeSearchStates(newer, older, now)
  assert.equal(replayed.lastSearchAt, newer.lastSearchAt, 'old token cannot rewind lastSearchAt')
  assert.equal(
    replayed.quotaExhaustedUntil,
    newer.quotaExhaustedUntil,
    'old token cannot rewind quota cooldown',
  )
})

// Publishing-side coverage (SHA-conflict retry, unchanged search state) now
// lives in tests/atomic-publish.test.ts against the atomic Git Data publisher.
