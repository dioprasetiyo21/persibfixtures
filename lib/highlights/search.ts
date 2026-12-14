import type { RawFixture } from '@/lib/types'
import {
  YoutubeApiError,
  YoutubeConfigError,
  YoutubeQuotaError,
  youtubeApiKey,
  youtubeSearch,
  youtubeSearchEnabled,
  youtubeVideos,
  type YoutubeSearchItem,
  type YoutubeVideoItem,
} from '@/lib/youtube/client'
import { COMPETITION_MAP } from '@/lib/competitions'
import {
  buildSearchQueries,
  scoreCandidate,
  searchQueryHash,
} from './query'
import type {
  HighlightCandidate,
  HighlightManualTarget,
  HighlightPreview,
  HighlightSearchState,
  HighlightSkipped,
  HighlightStore,
} from './types'
import {
  VIDEO_ID_PATTERN,
  cooldownActive,
  isPublishableHighlight,
  parseIsoDuration,
  searchStateChanged,
  watchUrl,
} from './validate'

/** Hard cap on attempted search.list calls per refresh, including failures and fallbacks. */
const MAX_SEARCH_CALLS_PER_RUN = 12
export const MAX_MANUAL_TARGETS = 20
const MAX_CANDIDATES_PER_FIXTURE = 3
const MIN_CANDIDATE_SCORE = 45
const SEARCH_RESULTS_PER_QUERY = 25
const LOOKBACK_DAYS = 1
const MIN_VIDEO_SECONDS = 20
const MAX_VIDEO_SECONDS = 4 * 60 * 60
const TARGET_REGION = 'ID'

/** Start of a WIB calendar day, shifted by whole days and returned as RFC 3339. */
function wibDayStartIso(date: string, dayOffset: number): string | undefined {
  const base = Date.parse(`${date}T00:00:00+07:00`)
  if (!Number.isFinite(base)) return undefined
  return new Date(base + dayOffset * 86_400_000).toISOString()
}

function thumbnailFor(video: YoutubeVideoItem): string | undefined {
  const thumbs = video.snippet?.thumbnails
  return thumbs?.medium?.url ?? thumbs?.high?.url ?? thumbs?.default?.url
}

/** Rejects private, deleted, live, region-blocked, or non-embeddable videos. */
function playabilityIssue(video: YoutubeVideoItem, durationSeconds: number): string | null {
  if (!video.id || !VIDEO_ID_PATTERN.test(video.id)) return 'Invalid video id'
  if (video.snippet?.liveBroadcastContent && video.snippet.liveBroadcastContent !== 'none') {
    return 'Video is live or upcoming'
  }
  if (video.status?.uploadStatus !== 'processed') return 'Video is not processed'
  if (video.status?.privacyStatus === 'private') return 'Video is private'
  if (video.status?.embeddable !== true) return 'Embedding is disabled'
  if (durationSeconds < MIN_VIDEO_SECONDS || durationSeconds > MAX_VIDEO_SECONDS) {
    return 'Duration is outside a plausible range'
  }

  const restriction = video.contentDetails?.regionRestriction
  if (restriction) {
    const blocked = (restriction.blocked ?? []).map((code) => code.toUpperCase())
    const allowed = restriction.allowed?.map((code) => code.toUpperCase())
    if (blocked.includes(TARGET_REGION)) return 'Video is blocked in Indonesia'
    if (allowed && allowed.length > 0 && !allowed.includes(TARGET_REGION)) {
      return 'Video is not available in Indonesia'
    }
  }

  if (video.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted') {
    return 'Video is age restricted'
  }
  if (/18\+|age restricted/i.test(`${video.snippet?.title ?? ''} ${video.snippet?.description ?? ''}`)) {
    return 'Video appears to be age restricted'
  }
  return null
}

export interface ManualVideoVerification {
  ok: boolean
  reason?: string
  video?: YoutubeVideoItem
}

/**
 * Verifies manually supplied video IDs with the same eligibility rules used for
 * automatic candidates. One batched videos.list call keeps quota cost at 1 unit.
 */
export async function verifyManualVideos(
  ids: string[],
): Promise<Record<string, ManualVideoVerification>> {
  const unique = [...new Set(ids)].filter(Boolean)
  if (unique.length === 0) return {}

  try {
    const videos = await youtubeVideos(unique)
    const byId = new Map(videos.map((video) => [video.id ?? '', video]))
    const result: Record<string, ManualVideoVerification> = {}
    for (const id of unique) {
      const video = byId.get(id)
      if (!video) {
        result[id] = { ok: false, reason: 'Video was not found' }
        continue
      }
      const durationSeconds = parseIsoDuration(video.contentDetails?.duration)
      if (durationSeconds === null) {
        result[id] = { ok: false, reason: 'Video duration could not be verified' }
        continue
      }
      const issue = playabilityIssue(video, durationSeconds)
      result[id] = issue ? { ok: false, reason: issue } : { ok: true, video }
    }
    return result
  } catch (error) {
    const reason =
      error instanceof YoutubeQuotaError
        ? `YouTube quota exhausted; retry after ${error.retryAfter}`
        : error instanceof YoutubeConfigError
          ? error.message
          : error instanceof YoutubeApiError
            ? `YouTube verification is temporarily unavailable (HTTP ${error.status})`
            : 'Manual URL verification failed unexpectedly'
    return Object.fromEntries(unique.map((id) => [id, { ok: false, reason }]))
  }
}

export interface HighlightSearchResult {
  preview: HighlightPreview
  searchState: HighlightSearchState
}

interface FixtureSearchState {
  fixture: RawFixture
  queries: string[]
  nextQuery: number
  seenVideoIds: Set<string>
  candidates: HighlightCandidate[]
  queryHash: string
  successfulSearch: boolean
}

/**
 * Builds preview-only candidates for finished fixtures. Nothing here writes to
 * GitHub; approval is handled later by the signed confirmation flow.
 */
export async function findHighlightCandidates(
  fixtures: RawFixture[],
  store: HighlightStore,
): Promise<HighlightSearchResult> {
  const now = new Date()
  const originalSearchState: HighlightSearchState = { ...(store.searchState ?? {}) }
  const searchState: HighlightSearchState = { ...originalSearchState }
  const warnings: string[] = []
  const addWarning = (message: string) => {
    if (!warnings.includes(message)) warnings.push(message)
  }
  const skipped: HighlightSkipped[] = []
  const candidates: HighlightCandidate[] = []
  const manualTargets: HighlightManualTarget[] = []
  const searchable: RawFixture[] = []
  let truncatedManualTargets = 0
  let searchCalls = 0
  const searchedFixtures = new Set<string>()

  const quotaActive = !!searchState.quotaExhaustedUntil &&
    Date.parse(searchState.quotaExhaustedUntil) > now.getTime()
  const enabled = youtubeSearchEnabled()
  const hasKey = !!youtubeApiKey()

  const sorted = [...fixtures].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  for (const fixture of sorted) {
    const existing = store.highlights[fixture.id]
    const label = `${fixture.opponent} · ${fixture.date ?? 'TBA'}`
    const comp = COMPETITION_MAP[fixture.competition]

    if (existing?.source === 'manual') {
      skipped.push({ fixtureId: fixture.id, label, reason: 'Manual highlight is locked' })
      continue
    }
    if (isPublishableHighlight(existing)) {
      skipped.push({ fixtureId: fixture.id, label, reason: 'Highlight is already published' })
      continue
    }
    if (manualTargets.length < MAX_MANUAL_TARGETS) {
      manualTargets.push({
        fixtureId: fixture.id,
        label: `${comp?.short ?? fixture.competition} · ${label}`,
        competition: fixture.competition,
        date: fixture.date,
      })
    } else {
      truncatedManualTargets++
      skipped.push({
        fixtureId: fixture.id,
        label,
        reason: `Manual URL limit reached (${MAX_MANUAL_TARGETS}); this match was not added to the manual list`,
      })
    }
    if (!enabled) continue
    if (quotaActive || cooldownActive(existing, now)) {
      skipped.push({
        fixtureId: fixture.id,
        label,
        reason: quotaActive ? 'YouTube search is in quota cooldown' : 'Fixture is in search cooldown',
        ...(!quotaActive && existing?.nextSearchAfter
          ? { nextSearchAfter: existing.nextSearchAfter }
          : {}),
      })
      continue
    }
    searchable.push(fixture)
  }

  if (truncatedManualTargets > 0) {
    warnings.push(
      `${truncatedManualTargets} finished match(es) were omitted from the manual URL list because the limit of ${MAX_MANUAL_TARGETS} was reached.`,
    )
  }

  if (!enabled) {
    warnings.push(
      hasKey
        ? 'Automatic highlight search is disabled by YOUTUBE_HIGHLIGHTS_ENABLED. Manual URLs are still available.'
        : 'YOUTUBE_API_KEY is not configured; automatic highlight search was skipped. Manual URLs are still available.',
    )
  }
  if (quotaActive && searchState.quotaExhaustedUntil) {
    warnings.push(`YouTube search is paused until ${searchState.quotaExhaustedUntil} after quota exhaustion.`)
  }

  // Every searchable fixture gets one primary query before any fallbacks, so a
  // single expensive fixture cannot starve the rest of the run.
  const fixtureBudget = Math.min(searchable.length, MAX_SEARCH_CALLS_PER_RUN)
  for (const fixture of searchable.slice(fixtureBudget)) {
    skipped.push({
      fixtureId: fixture.id,
      label: `${fixture.opponent} · ${fixture.date ?? 'TBA'}`,
      reason: 'Search limit for this refresh reached; a manual URL can still be supplied',
    })
  }

  const states: FixtureSearchState[] = searchable
    .slice(0, fixtureBudget)
    .map((fixture) => ({
      fixture,
      queries: buildSearchQueries(fixture),
      nextQuery: 0,
      seenVideoIds: new Set<string>(),
      candidates: [],
      queryHash: searchQueryHash(fixture),
      successfulSearch: false,
    }))

  const processResults = async (
    state: FixtureSearchState,
    results: YoutubeSearchItem[],
  ): Promise<void> => {
    const items: Array<{ videoId: string; item: YoutubeSearchItem }> = []
    for (const item of results) {
      const videoId = item.id?.videoId
      if (!videoId || !VIDEO_ID_PATTERN.test(videoId) || state.seenVideoIds.has(videoId)) continue
      state.seenVideoIds.add(videoId)
      items.push({ videoId, item })
    }
    if (items.length === 0) return

    const videos = await youtubeVideos(items.map((entry) => entry.videoId))
    const byId = new Map(videos.map((video) => [video.id ?? '', video]))

    for (const { videoId, item } of items) {
      const video = byId.get(videoId)
      if (!video) {
        skipped.push({
          fixtureId: state.fixture.id,
          label: `${state.fixture.opponent} · ${videoId}`,
          reason: 'Video details could not be verified',
        })
        continue
      }

      const durationSeconds = parseIsoDuration(video.contentDetails?.duration)
      if (durationSeconds === null) {
        skipped.push({
          fixtureId: state.fixture.id,
          label: `${state.fixture.opponent} · ${videoId}`,
          reason: 'Video duration could not be verified',
        })
        continue
      }

      const issue = playabilityIssue(video, durationSeconds)
      if (issue) {
        skipped.push({
          fixtureId: state.fixture.id,
          label: `${state.fixture.opponent} · ${videoId}`,
          reason: issue,
        })
        continue
      }

      const publishedAt =
        video.snippet?.publishedAt ?? item.snippet?.publishedAt ?? now.toISOString()
      const scored = scoreCandidate(state.fixture, {
        title: video.snippet?.title ?? item.snippet?.title ?? '',
        description: video.snippet?.description ?? item.snippet?.description ?? '',
        channelTitle: video.snippet?.channelTitle ?? item.snippet?.channelTitle ?? '',
        publishedAt,
        durationSeconds,
      })
      if (!scored.qualifying) {
        skipped.push({
          fixtureId: state.fixture.id,
          label: `${state.fixture.opponent} · ${videoId}`,
          reason: scored.rejection ?? 'Candidate did not match this fixture',
        })
        continue
      }
      if (scored.score < MIN_CANDIDATE_SCORE) {
        skipped.push({
          fixtureId: state.fixture.id,
          label: `${state.fixture.opponent} · ${videoId}`,
          reason: `Relevance score ${scored.score} is below the ${MIN_CANDIDATE_SCORE} threshold`,
        })
        continue
      }

      state.candidates.push({
        id: `${state.fixture.id}:${videoId}`,
        fixtureId: state.fixture.id,
        videoId,
        url: watchUrl(videoId),
        title: video.snippet?.title ?? item.snippet?.title ?? 'Match highlights',
        channel: video.snippet?.channelTitle ?? item.snippet?.channelTitle ?? 'YouTube',
        ...(video.snippet?.channelId ? { channelId: video.snippet.channelId } : {}),
        ...(thumbnailFor(video) ? { thumbnailUrl: thumbnailFor(video) } : {}),
        publishedAt,
        durationSeconds,
        queryHash: state.queryHash,
        score: scored.score,
        reasons: scored.reasons,
      })
    }
  }

  type QueryOutcome = 'success' | 'failed' | 'stop'

  const runNextQuery = async (state: FixtureSearchState): Promise<QueryOutcome> => {
    // The budget is enforced here, immediately before dispatch, so every
    // attempted search.list request consumes a slot even if the request fails.
    if (searchCalls >= MAX_SEARCH_CALLS_PER_RUN) return 'stop'

    const query = state.queries[state.nextQuery]
    if (!query) return 'failed'
    state.nextQuery++
    searchCalls++

    try {
      const results = await youtubeSearch({
        query,
        maxResults: SEARCH_RESULTS_PER_QUERY,
        publishedAfter: state.fixture.date
          ? wibDayStartIso(state.fixture.date, -LOOKBACK_DAYS)
          : undefined,
      })
      if (!state.successfulSearch) {
        state.successfulSearch = true
        searchedFixtures.add(state.fixture.id)
      }
      await processResults(state, results)
      return 'success'
    } catch (error) {
      if (error instanceof YoutubeQuotaError) {
        searchState.quotaExhaustedUntil = error.retryAfter
        warnings.push(`YouTube quota exhausted; automatic search will resume after ${error.retryAfter}.`)
        return 'stop'
      }
      if (error instanceof YoutubeConfigError) {
        warnings.push(`Automatic highlight search could not start: ${error.message}`)
        return 'stop'
      }
      if (error instanceof YoutubeApiError) {
        addWarning(`YouTube search is temporarily unavailable (HTTP ${error.status}). Manual URLs are still available.`)
        return 'failed'
      }
      addWarning('Automatic highlight search failed unexpectedly. Manual URLs are still available.')
      return 'failed'
    }
  }

  // Pass 1: one primary query per fixture, preserving breadth within the budget.
  // A transient failure consumes its slot but does not prevent other fixtures
  // from using the remaining budget. Quota and configuration errors stop the run.
  let searchStopped = false
  for (const state of states) {
    if (searchCalls >= MAX_SEARCH_CALLS_PER_RUN) break
    const outcome = await runNextQuery(state)
    if (outcome === 'stop') {
      searchStopped = true
      break
    }
  }

  // Pass 2: spend the remaining calls on fallbacks, fixtures with the fewest
  // candidates first, and stop as soon as each fixture has enough choices.
  if (!searchStopped) {
    const pending = states
      .filter(
        (state) =>
          state.nextQuery < state.queries.length &&
          state.candidates.length < MAX_CANDIDATES_PER_FIXTURE,
      )
      .sort((a, b) => a.candidates.length - b.candidates.length)

    for (const state of pending) {
      while (
        state.nextQuery < state.queries.length &&
        state.candidates.length < MAX_CANDIDATES_PER_FIXTURE &&
        searchCalls < MAX_SEARCH_CALLS_PER_RUN
      ) {
        const outcome = await runNextQuery(state)
        if (outcome === 'stop') {
          searchStopped = true
          break
        }
        if (outcome === 'failed') break
      }
      if (searchStopped) break
    }
  }

  for (const state of states) {
    state.candidates.sort(
      (a, b) => b.score - a.score || a.videoId.localeCompare(b.videoId),
    )
    candidates.push(...state.candidates.slice(0, MAX_CANDIDATES_PER_FIXTURE))
  }

  const searched = searchedFixtures.size
  if (searched > 0) searchState.lastSearchAt = now.toISOString()
  if (enabled && !quotaActive && searched > 0 && candidates.length === 0) {
    warnings.push('No suitable public highlight candidates were found for the checked matches.')
  }

  return {
    preview: {
      candidates,
      manualTargets,
      skipped,
      warnings,
      searchStateChanged: searchStateChanged(originalSearchState, searchState, now),
      search: {
        enabled,
        checked: sorted.length,
        searched,
        searchCalls,
        skipped: skipped.length,
        ...(searchState.quotaExhaustedUntil ? { quotaExhaustedUntil: searchState.quotaExhaustedUntil } : {}),
        ...(warnings.length > 0 ? { error: warnings[0] } : {}),
      },
    },
    searchState,
  }
}
