import { elapsedMs, logStructured } from './sync/observability'
import {
  fetchSourceMatches,
  SCORE_SOURCES_TAG,
  type SourceMatch,
  type SourceReport,
} from './score-sources'
import type { RawFixture } from './types'

/**
 * Publication already invalidates the existing `fixtures` tag on success.
 * Tagging our cache entries with both tags lets publication and scoped
 * score-source refreshes invalidate the same entries without touching
 * unrelated caches.
 */
export const FIXTURES_TAG = 'fixtures'
export const SCORE_SOURCES_REVALIDATE_SECONDS = 45
const SCORE_SOURCES_KEY = 'score-sources'

export interface ScoreSourceResult {
  matches: SourceMatch[]
  reports: SourceReport[]
}

export interface ScoreSourceCacheDriver {
  getOrCompute(
    signature: string,
    compute: () => Promise<ScoreSourceResult>,
  ): Promise<ScoreSourceResult>
}

/**
 * Deterministic signature of only the pending fields that affect source
 * selection, week fan-out, scraper queries or score matching.
 */
export function pendingSignature(pending: RawFixture[]): string {
  return JSON.stringify(
    pending.map((f) => [
      f.id,
      f.competition,
      f.sourceKey,
      f.opponent,
      f.date,
      f.kickoff ?? null,
      f.round,
      f.status,
      f.sourceMatchId ?? null,
    ]),
  )
}

class AllSourcesFailedError extends Error {
  constructor(readonly result: ScoreSourceResult) {
    super('All score sources failed')
    this.name = 'AllSourcesFailedError'
  }
}

/**
 * Default driver using Next.js' built-in tagged cache. Loaded lazily so tests
 * can run outside the Next.js runtime with an injected driver.
 *
 * There is only ONE cached callback identity for normal reads. Fresh requests
 * invalidate the shared `score-sources` tag (both this cache entry and the
 * `fetchText` responses) and let the next normal read repopulate that exact
 * identity, avoiding a second callback with a different `toString()` key.
 */
function nextCacheDriver(): ScoreSourceCacheDriver {
  const { unstable_cache } = require('next/cache') as typeof import('next/cache')
  const options = {
    tags: [FIXTURES_TAG, SCORE_SOURCES_TAG],
    revalidate: SCORE_SOURCES_REVALIDATE_SECONDS,
  }
  return {
    getOrCompute(signature, compute) {
      return unstable_cache(compute, [SCORE_SOURCES_KEY, signature], options)()
    },
  }
}

let injectedDriver: ScoreSourceCacheDriver | null = null
let injectedInvalidator: (() => void | Promise<void>) | null = null

/** Test seam for deterministic cache verification; `null` restores Next cache. */
export function setScoreSourceCacheDriver(driver: ScoreSourceCacheDriver | null): void {
  injectedDriver = driver
}

/** Test seam for scoped tag invalidation; `null` restores revalidateTag. */
export function setScoreSourceInvalidator(
  invalidator: (() => void | Promise<void>) | null,
): void {
  injectedInvalidator = invalidator
}

async function invalidateScoreSources(): Promise<void> {
  if (injectedInvalidator) {
    await injectedInvalidator()
    return
  }
  const { revalidateTag } = require('next/cache') as typeof import('next/cache')
  revalidateTag(SCORE_SOURCES_TAG, { expire: 0 })
}

/**
 * Short-lived cache around score-source processing for repeated public reads.
 * Fresh requests bypass the cached read, fetch upstream directly, and on
 * success invalidate only the scoped `score-sources` tag so the next normal
 * request repopulates the same cache identity with the fresh result.
 * All-source failures are never stored as a successful empty result.
 */
export async function cachedFetchSourceMatches(
  pending: RawFixture[],
  mode: { fresh: boolean },
): Promise<ScoreSourceResult> {
  if (pending.length === 0) return fetchSourceMatches(pending, mode)
  const signature = pendingSignature(pending)
  const driver = injectedDriver ?? nextCacheDriver()
  const allFailed = (result: ScoreSourceResult) =>
    result.reports.length > 0 && result.reports.every((report) => !report.ok)
  const started = Date.now()

  if (mode.fresh) {
    // Bypass the cached read and always hit upstream; only invalidate the
    // scoped tag after a non-failing result so valid caches survive failures.
    const result = await fetchSourceMatches(pending, mode)
    if (!allFailed(result)) await invalidateScoreSources()
    logStructured({
      operation: 'score_sources_cache',
      stage: 'fresh',
      status: allFailed(result) ? 'failed' : 'ok',
      durationMs: elapsedMs(started),
    })
    return result
  }

  let computed = false
  try {
    const result = await driver.getOrCompute(signature, async () => {
      computed = true
      const freshResult = await fetchSourceMatches(pending, mode)
      // Throwing prevents unstable_cache from persisting an all-failed result.
      if (allFailed(freshResult)) throw new AllSourcesFailedError(freshResult)
      return freshResult
    })
    logStructured({
      operation: 'score_sources_cache',
      stage: 'read',
      status: computed ? 'miss' : 'hit',
      durationMs: elapsedMs(started),
    })
    return result
  } catch (error) {
    if (error instanceof AllSourcesFailedError) {
      logStructured({
        operation: 'score_sources_cache',
        stage: 'read',
        status: 'failed',
        durationMs: elapsedMs(started),
      })
      return error.result
    }
    throw error
  }
}
