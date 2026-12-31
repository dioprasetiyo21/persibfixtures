import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import type { RawFixture } from '../lib/types'
import type { ScoreSourceCacheDriver, ScoreSourceResult } from '../lib/score-sources-cache'

const sources = require('../lib/score-sources') as typeof import('../lib/score-sources')
const cache = require('../lib/score-sources-cache') as typeof import('../lib/score-sources-cache')
const run = require('../lib/sync/run') as typeof import('../lib/sync/run')
const publish = require('../lib/sync/publish') as typeof import('../lib/sync/publish')
const nextCache = require('next/cache') as typeof import('next/cache')

function pendingFixture(overrides: Partial<RawFixture> = {}): RawFixture {
  return {
    id: 'sl-16',
    competition: 'SL',
    round: 'Putaran 1 · Pekan 16',
    date: '2026-12-23',
    kickoff: '19:00',
    kickoffConfirmed: true,
    opponent: 'Bhayangkara Presisi',
    venueType: 'home',
    stadium: 'GBLA',
    status: 'scheduled',
    sourceKey: 'ileague',
    verifiedAt: '2026-12-01',
    ...overrides,
  }
}

interface CacheEntry {
  value: ScoreSourceResult
  expiresAt: number
  tags: string[]
}

/**
 * Reproduces Next.js 16.4.6 unstable_cache's identity: `${cb.toString()}-${keyParts}`.
 * Unlike a signature-only fake, this detects fresh/normal callback mismatches.
 */
interface FakeDriver {
  now: number
  entries: Map<string, CacheEntry>
  calls: string[]
  driver: ScoreSourceCacheDriver
  invalidateTag: (tag: string) => void
}

function fakeDriver(): FakeDriver {
  const state: FakeDriver = {
    now: 1_000_000,
    entries: new Map(),
    calls: [],
    driver: {
      getOrCompute: async (signature, compute) => {
        // Matches unstable-cache.js:54 fixedKey = `${cb.toString()}-${keyParts}`.
        const key = `${compute.toString()}|${signature}`
        state.calls.push(key)
        const hit = state.entries.get(key)
        if (hit && hit.expiresAt > state.now) return hit.value
        const value = await compute()
        state.entries.set(key, {
          value,
          expiresAt: state.now + cache.SCORE_SOURCES_REVALIDATE_SECONDS * 1000,
          tags: [cache.FIXTURES_TAG, sources.SCORE_SOURCES_TAG],
        })
        return value
      },
    },
    invalidateTag: (tag) => {
      for (const [key, entry] of state.entries) {
        if (entry.tags.includes(tag)) state.entries.delete(key)
      }
    },
  }
  return state
}

let originalFetchSourceMatches: typeof sources.fetchSourceMatches
let originalRevalidateTag: typeof nextCache.revalidateTag
let computeCount: number
let freshComputeCount: number
let sourceResult: () => ScoreSourceResult
let revalidateCalls: Array<[string, unknown]>

beforeEach(() => {
  originalFetchSourceMatches = sources.fetchSourceMatches
  originalRevalidateTag = nextCache.revalidateTag
  computeCount = 0
  freshComputeCount = 0
  sourceResult = () => ({
    matches: [
      { competition: 'SL', date: '2026-12-23', opponent: 'Bhayangkara Presisi', score: { persib: 2, opponent: 0 } },
    ],
    reports: [{ name: 'BRI Super League (ileague.id)', ok: true, found: 1 }],
  })
  sources.fetchSourceMatches = (async (_pending: unknown, mode: { fresh: boolean }) => {
    if (mode.fresh) freshComputeCount++
    else computeCount++
    return sourceResult()
  }) as never
  nextCache.revalidateTag = ((tag: string, profile: unknown) => {
    revalidateCalls.push([tag, profile])
  }) as never
  revalidateCalls = []
})

function restore() {
  sources.fetchSourceMatches = originalFetchSourceMatches
  nextCache.revalidateTag = originalRevalidateTag
  cache.setScoreSourceCacheDriver(null)
  cache.setScoreSourceInvalidator(null)
}

test('identical pending-fixture signatures reuse a valid cache entry', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  try {
    const pending = [pendingFixture()]
    const first = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    const second = await cache.cachedFetchSourceMatches([pendingFixture()], { fresh: false })
    assert.equal(computeCount, 1)
    assert.deepEqual(first, second)
    assert.equal(fake.calls.length, 2)
    assert.equal(fake.calls[0], fake.calls[1])
  } finally {
    restore()
  }
})

test('different pending-fixture signatures do not collide', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  try {
    const base = [pendingFixture()]
    const variations: RawFixture[][] = [
      [pendingFixture({ id: 'sl-17' })],
      [pendingFixture({ competition: 'ILC' })],
      [pendingFixture({ sourceKey: 'afc' })],
      [pendingFixture({ opponent: 'PSM Makassar' })],
      [pendingFixture({ date: '2026-12-24' })],
      [pendingFixture({ round: 'Putaran 1 · Pekan 17' })],
      [pendingFixture({ sourceMatchId: 'match-99' })],
      [...base, pendingFixture({ id: 'sl-17', round: 'Putaran 1 · Pekan 17' })],
    ]
    await cache.cachedFetchSourceMatches(base, { fresh: false })
    const signatures = new Set([cache.pendingSignature(base)])
    for (const pending of variations) {
      const signature = cache.pendingSignature(pending)
      assert.equal(signatures.has(signature), false, `signature collision for ${signature}`)
      signatures.add(signature)
      await cache.cachedFetchSourceMatches(pending, { fresh: false })
    }
    assert.equal(computeCount, variations.length + 1)
  } finally {
    restore()
  }
})

test('expired entries are refreshed using a controlled clock', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  try {
    const pending = [pendingFixture()]
    await cache.cachedFetchSourceMatches(pending, { fresh: false })
    fake.now += cache.SCORE_SOURCES_REVALIDATE_SECONDS * 1000 - 1
    await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(computeCount, 1, 'still valid before TTL')
    fake.now += 1
    await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(computeCount, 2, 'refreshed after TTL')
  } finally {
    restore()
  }
})

test('fresh result replaces the cached identity used by subsequent normal requests', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  cache.setScoreSourceInvalidator(() => fake.invalidateTag(sources.SCORE_SOURCES_TAG))
  try {
    const pending = [pendingFixture()]
    const first = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(first.matches[0].score.persib, 2)
    assert.equal(computeCount, 1)

    // Upstream changes from A (2-0) to B (3-1).
    sourceResult = () => ({
      matches: [
        { competition: 'SL', date: '2026-12-23', opponent: 'Bhayangkara Presisi', score: { persib: 3, opponent: 1 } },
      ],
      reports: [{ name: 'BRI Super League (ileague.id)', ok: true, found: 1 }],
    })
    const fresh = await cache.cachedFetchSourceMatches(pending, { fresh: true })
    assert.equal(fresh.matches[0].score.persib, 3)
    assert.equal(freshComputeCount, 1, 'fresh request reaches upstream exactly once')

    const afterFresh = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(afterFresh.matches[0].score.persib, 3, 'normal request sees fresh B, not stale A')
    assert.equal(computeCount, 2, 'normal request recomputes from upstream once after invalidation')

    const cached = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(cached.matches[0].score.persib, 3)
    assert.equal(computeCount, 2, 'subsequent normal requests hit cache without upstream refetch')
  } finally {
    restore()
  }
})

test('partial source failure preserves existing fallback behaviour', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  sourceResult = () => ({
    matches: [
      { competition: 'SL', date: '2026-12-23', opponent: 'Bhayangkara Presisi', score: { persib: 2, opponent: 0 } },
    ],
    reports: [
      { name: 'BRI Super League (ileague.id)', ok: true, found: 1 },
      { name: 'Shopee Cup (aseanutdfc.com)', ok: false, found: 0, error: 'timeout' },
    ],
  })
  try {
    const pending = [pendingFixture()]
    const first = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    const second = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(computeCount, 1)
    assert.equal(first.matches.length, 1)
    assert.deepEqual(first.reports, second.reports)
    assert.equal(first.reports[1].ok, false, 'failed report is preserved, not converted to success')
  } finally {
    restore()
  }
})

test('all-source failure is never cached as a successful empty result', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  sourceResult = () => ({
    matches: [],
    reports: [
      { name: 'BRI Super League (ileague.id)', ok: false, found: 0, error: 'timeout' },
      { name: 'Shopee Cup (aseanutdfc.com)', ok: false, found: 0, error: '500' },
    ],
  })
  try {
    const pending = [pendingFixture()]
    const first = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    const second = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(computeCount, 2, 'all-failed result is recomputed, not cached')
    assert.deepEqual(first.matches, [])
    assert.equal(first.reports.every((r) => !r.ok), true)
    assert.equal(second.reports.every((r) => !r.ok), true)
    assert.equal(fake.entries.size, 0)
  } finally {
    restore()
  }
})

test('failed fresh fetch does not invalidate a valid cache entry', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  cache.setScoreSourceInvalidator(() => fake.invalidateTag(sources.SCORE_SOURCES_TAG))
  try {
    const pending = [pendingFixture()]
    const initial = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(initial.matches[0].score.persib, 2)

    sourceResult = () => ({
      matches: [],
      reports: [{ name: 'BRI Super League (ileague.id)', ok: false, found: 0, error: 'timeout' }],
    })
    const failedFresh = await cache.cachedFetchSourceMatches(pending, { fresh: true })
    assert.equal(freshComputeCount, 1)
    assert.equal(failedFresh.reports[0].ok, false)
    assert.equal(fake.entries.size, 1, 'valid cache entry survives a failed fresh fetch')

    const cached = await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(cached.matches[0].score.persib, 2, 'cached A remains intact')
    assert.equal(computeCount, 1, 'normal request still hits the preserved cache')
  } finally {
    restore()
  }
})

test('fresh invalidation is scoped to score sources only', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  cache.setScoreSourceInvalidator(() => fake.invalidateTag(sources.SCORE_SOURCES_TAG))
  try {
    const pending = [pendingFixture()]
    await cache.cachedFetchSourceMatches(pending, { fresh: false })
    const key = [...fake.entries.keys()][0]
    fake.entries.set('unrelated-fixtures-entry', {
      value: { matches: [], reports: [] },
      expiresAt: fake.now + 100_000,
      tags: [cache.FIXTURES_TAG],
    })
    await cache.cachedFetchSourceMatches(pending, { fresh: true })
    assert.equal(fake.entries.has(key), false, 'score-source entry invalidated')
    assert.equal(fake.entries.has('unrelated-fixtures-entry'), true, 'unrelated fixture cache preserved')
  } finally {
    restore()
  }
})

test('empty pending input performs no caching and returns empty results', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  sourceResult = () => ({ matches: [], reports: [] })
  try {
    const first = await cache.cachedFetchSourceMatches([], { fresh: false })
    const second = await cache.cachedFetchSourceMatches([], { fresh: false })
    assert.equal(computeCount, 2)
    assert.deepEqual(first, { matches: [], reports: [] })
    assert.deepEqual(second, { matches: [], reports: [] })
    assert.equal(fake.entries.size, 0)
  } finally {
    restore()
  }
})

test('successful fixture publication invalidates the shared fixtures cache tag', async () => {
  const fake = fakeDriver()
  cache.setScoreSourceCacheDriver(fake.driver)
  const originalPublish = publish.publishPending
  try {
    publish.publishPending = (async () => ({
      committed: true,
      commit: { sha: 'commit-1', url: 'https://github.test/commit/commit-1', message: 'msg' },
      files: [{ path: 'data/fixtures.json', committed: true, sha: 'blob', action: 'changed' }],
      applied: 1,
      warnings: [],
      fileSha: 'blob',
    })) as never
    const token = require('../lib/sync/pending').signPending({
      v: 1,
      kind: 'scores',
      exp: Date.now() + 60_000,
      iat: Date.now(),
      baseSha: null,
      changes: [],
    }).token
    await run.confirmPending(token)
    assert.deepEqual(revalidateCalls[0], [cache.FIXTURES_TAG, { expire: 0 }])
    assert.equal(cache.FIXTURES_TAG, 'fixtures')

    // Simulate Next.js tag invalidation before the next cached read.
    fake.invalidateTag(cache.FIXTURES_TAG)
    const pending = [pendingFixture()]
    await cache.cachedFetchSourceMatches(pending, { fresh: false })
    await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(computeCount, 1)
    fake.invalidateTag(cache.FIXTURES_TAG)
    await cache.cachedFetchSourceMatches(pending, { fresh: false })
    assert.equal(computeCount, 2, 'revalidated tag forces a fresh score-source computation')
  } finally {
    publish.publishPending = originalPublish
    restore()
  }
})

test('failed and no-op publications do not invalidate the cache', async () => {
  const originalPublish = publish.publishPending
  try {
    const token = require('../lib/sync/pending').signPending({
      v: 1,
      kind: 'scores',
      exp: Date.now() + 60_000,
      iat: Date.now(),
      baseSha: null,
      changes: [],
    }).token

    publish.publishPending = (async () => {
      throw new Error('GitHub failed')
    }) as never
    await assert.rejects(run.confirmPending(token), /GitHub failed/)
    assert.equal(revalidateCalls.length, 0, 'failed publish does not invalidate')

    publish.publishPending = (async () => ({
      committed: false,
      commit: null,
      files: [],
      applied: 0,
      warnings: [],
      fileSha: null,
    })) as never
    const noop = await run.confirmPending(token)
    assert.equal(noop.committed, false)
    assert.equal(revalidateCalls.length, 0, 'no-op publish does not invalidate')
  } finally {
    publish.publishPending = originalPublish
    restore()
  }
})
