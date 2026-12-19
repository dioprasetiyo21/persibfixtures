import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HighlightStore, StoredHighlight } from '../lib/highlights/types'

const store = require('../lib/highlights/store') as typeof import('../lib/highlights/store')
const validate = require('../lib/highlights/validate') as typeof import('../lib/highlights/validate')

function rejected(overrides: Partial<StoredHighlight> = {}): StoredHighlight {
  return {
    fixtureId: 'fx-1',
    source: 'youtube',
    status: 'rejected',
    updatedAt: '2026-11-30T00:00:00Z',
    nextSearchAfter: '2026-12-14T00:00:00Z',
    reason: store.REJECT_REASON,
    ...overrides,
  }
}

function storeWith(entry: StoredHighlight): HighlightStore {
  return { highlights: { [entry.fixtureId]: entry } }
}

const rejectOperation = { fixtureId: 'fx-1', action: 'reject' as const, source: 'youtube' as const }

test('replaying a rejection during its active cooldown is a no-op', () => {
  const now = new Date('2026-12-01T00:00:00Z')
  const existing = rejected({ nextSearchAfter: '2026-12-14T00:00:00Z' })

  const merged = store.mergeHighlightOperations(storeWith(existing), [rejectOperation], now)

  assert.equal(merged.applied, 0, 'active cooldown is not refreshed')
  assert.deepEqual(merged.store.highlights['fx-1'], existing, 'updatedAt and nextSearchAfter are unchanged')
  assert.deepEqual(merged.skipped, [
    { fixtureId: 'fx-1', reason: 'Rejection cooldown is already active' },
  ])
})

test('a rejection after the previous cooldown expired records a new entry and cooldown', () => {
  const now = new Date('2026-12-20T00:00:00Z')
  const existing = rejected({ nextSearchAfter: '2026-12-14T00:00:00Z' })

  const merged = store.mergeHighlightOperations(storeWith(existing), [rejectOperation], now)

  assert.equal(merged.applied, 1)
  assert.equal(merged.skipped.length, 0)
  const entry = merged.store.highlights['fx-1']
  assert.equal(entry.status, 'rejected')
  assert.notEqual(entry.updatedAt, existing.updatedAt)
  assert.equal(
    Date.parse(entry.nextSearchAfter ?? '') - now.getTime(),
    validate.AUTO_REJECT_COOLDOWN_MS,
    'a new rejection starts a fresh 14-day cooldown',
  )
})

test('an expired quota-independent rejection with no cooldown may be re-recorded', () => {
  const now = new Date('2026-12-20T00:00:00Z')
  const existing = rejected({ nextSearchAfter: undefined })

  const merged = store.mergeHighlightOperations(storeWith(existing), [rejectOperation], now)

  assert.equal(merged.applied, 1)
  assert.equal(Date.parse(merged.store.highlights['fx-1'].nextSearchAfter ?? '') > now.getTime(), true)
})

test('rejection replay never overrides a manual highlight lock', () => {
  const now = new Date('2026-12-01T00:00:00Z')
  const existing = rejected({
    source: 'manual',
    status: 'published',
    videoId: 'manual00001',
    url: 'https://www.youtube.com/watch?v=manual00001',
    title: 'Manual',
    channel: 'Manual URL',
  })

  const merged = store.mergeHighlightOperations(storeWith(existing), [rejectOperation], now)

  assert.equal(merged.applied, 0)
  assert.deepEqual(merged.store.highlights['fx-1'], existing)
  assert.deepEqual(merged.skipped, [
    { fixtureId: 'fx-1', reason: 'Published or manual highlight was kept' },
  ])
})

test('rejection replay never overrides a published highlight', () => {
  const now = new Date('2026-12-01T00:00:00Z')
  const existing = rejected({
    status: 'published',
    videoId: 'published01',
    url: 'https://www.youtube.com/watch?v=published01',
    title: 'Published',
    channel: 'YouTube',
  })

  const merged = store.mergeHighlightOperations(storeWith(existing), [rejectOperation], now)

  assert.equal(merged.applied, 0)
  assert.deepEqual(merged.store.highlights['fx-1'], existing)
})
