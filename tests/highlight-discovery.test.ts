import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import type { HighlightStore } from '../lib/highlights/types'
import type { RawFixture } from '../lib/types'
import type {
  YoutubeSearchItem,
  YoutubeVideoItem,
} from '../lib/youtube/client'
import {
  buildSearchQueries,
  buildSearchQuery,
  scoreCandidate,
} from '../lib/highlights/query'

process.env.YOUTUBE_API_KEY = 'test-only-key'
process.env.YOUTUBE_HIGHLIGHTS_ENABLED = 'true'

const client = require('../lib/youtube/client') as typeof import('../lib/youtube/client')
const search = require('../lib/highlights/search') as typeof import('../lib/highlights/search')
const originalSearch = client.youtubeSearch
const originalVideos = client.youtubeVideos

afterEach(() => {
  client.youtubeSearch = originalSearch
  client.youtubeVideos = originalVideos
})

function fixture(overrides: Partial<RawFixture> = {}): RawFixture {
  return {
    id: 'acc-03',
    competition: 'ACC',
    round: 'Group stage',
    date: '2026-12-10',
    kickoff: '18:30',
    kickoffConfirmed: true,
    opponent: 'Lion City Sailors',
    venueType: 'away',
    stadium: 'Jalan Besar Stadium',
    status: 'finished',
    score: { persib: 0, opponent: 3 },
    sourceKey: 'test',
    verifiedAt: '2026-12-10',
    ...overrides,
  }
}

function score(
  target: RawFixture,
  overrides: Partial<Parameters<typeof scoreCandidate>[1]> = {},
) {
  return scoreCandidate(target, {
    title: '',
    description: '',
    channelTitle: 'PERSIB',
    publishedAt: `${target.date ?? '2026-12-10'}T12:00:00Z`,
    durationSeconds: 10 * 60,
    ...overrides,
  })
}

function searchItem(videoId: string): YoutubeSearchItem {
  return { id: { videoId }, snippet: { title: '', publishedAt: '' } }
}

function video(id: string, overrides: Partial<YoutubeVideoItem> = {}): YoutubeVideoItem {
  return {
    id,
    snippet: {
      title: 'Lion City Sailors 3-0 Persib Bandung | Match Highlights | Shopee Cup 2026/27',
      description: 'Lion City Sailors vs Persib Bandung, 10 December 2026.',
      channelTitle: 'ASEAN United FC',
      channelId: 'UCtestchannel',
      publishedAt: '2026-12-10T12:00:00Z',
    },
    contentDetails: { duration: 'PT10M' },
    status: { uploadStatus: 'processed', privacyStatus: 'public', embeddable: true },
    ...overrides,
  }
}

function emptyStore(): HighlightStore {
  return { highlights: {}, searchState: {} }
}

function mockSearch(
  handler: (options: { query: string }) => YoutubeSearchItem[],
): { calls: string[] } {
  const calls: string[] = []
  client.youtubeSearch = (async (options: Parameters<typeof client.youtubeSearch>[0]) => {
    calls.push(options.query)
    return handler(options)
  }) as typeof client.youtubeSearch
  return { calls }
}

function mockVideos(byId: Map<string, YoutubeVideoItem>): { calls: string[][] } {
  const calls: string[][] = []
  client.youtubeVideos = (async (ids: string[]) => {
    calls.push(ids)
    return ids
      .map((id) => byId.get(id))
      .filter((entry): entry is YoutubeVideoItem => !!entry)
  }) as typeof client.youtubeVideos
  return { calls }
}

test('home fixtures put Persib first and use the Persib-first scoreline', () => {
  const home = fixture({
    id: 'sl-01',
    competition: 'SL',
    opponent: 'PSM Makassar',
    venueType: 'home',
    date: '2026-09-06',
    score: { persib: 3, opponent: 1 },
  })

  const queries = buildSearchQueries(home)

  assert.equal(queries[0], 'Persib Bandung PSM Makassar highlights')
  assert.ok(queries.includes('Persib Bandung PSM Makassar 3-1 highlights'))
  assert.equal(
    queries.some((query) => query.includes('1-3')),
    false,
    'home scoreline must not be reversed',
  )
})

test('away fixtures put the opponent first and use the opponent-first scoreline', () => {
  const away = fixture()
  const queries = buildSearchQueries(away)

  assert.equal(queries[0], 'Lion City Sailors Persib Bandung highlights')
  assert.ok(queries.includes('Lion City Sailors Persib Bandung 3-0 highlights'))
  assert.equal(
    queries.some((query) => query.includes('Persib Bandung vs Lion City Sailors 0 3')),
    false,
    'the old misleading away query must not be generated',
  )
  assert.equal(buildSearchQuery(away), 'Lion City Sailors Persib Bandung highlights')
})

test('ACC queries include the Shopee Cup alias', () => {
  const queries = buildSearchQueries(fixture())
  assert.ok(queries.some((query) => query.includes('Shopee Cup')))
})

test('long names do not truncate essential keywords or the opponent', () => {
  const long = fixture({
    opponent: 'Club Atletico De La Very Long Name United FC',
    competition: 'ACC',
  })
  const queries = buildSearchQueries(long)

  for (const query of queries) {
    assert.ok(query.endsWith('highlights'))
    assert.ok(query.includes('Club Atletico De La Very Long Name United FC'))
  }
  assert.ok(queries[0].startsWith('Club Atletico De La Very Long Name United FC'))
})

test('fallback queries are unique for a fixture', () => {
  const queries = buildSearchQueries(fixture())
  const keys = queries.map((query) => query.toLowerCase().replace(/\s+/g, ' '))
  assert.equal(new Set(keys).size, keys.length)
})

test('official home highlight passes scoring with every signal', () => {
  const home = fixture({
    id: 'sl-01',
    competition: 'SL',
    opponent: 'PSM Makassar',
    venueType: 'home',
    date: '2026-09-06',
    score: { persib: 3, opponent: 1 },
  })
  const result = score(home, {
    title: 'PERSIB 3-1 PSM Makassar | Match Highlights | BRI Super League 2026/27',
    description: 'PERSIB vs PSM Makassar, 6 September 2026.',
    publishedAt: '2026-09-06T14:00:00Z',
  })

  assert.equal(result.qualifying, true)
  assert.ok(result.score >= 45)
  assert.ok(result.reasons.includes('Both teams mentioned'))
  assert.ok(result.reasons.includes('Scoreline found'))
  assert.ok(result.reasons.includes('Competition context matched'))
})

test('official away highlight passes scoring', () => {
  const result = score(fixture(), {
    title: 'Lion City Sailors 3-0 Persib Bandung | Match Highlights | Shopee Cup 2026/27',
    description: 'Lion City Sailors vs Persib Bandung, 10 December 2026.',
    publishedAt: '2026-12-10T12:00:00Z',
  })

  assert.equal(result.qualifying, true)
  assert.ok(result.score >= 45)
  assert.ok(result.reasons.includes('Scoreline found'))
})

test('reverse scoreline orientation still passes', () => {
  const result = score(fixture(), {
    title: 'Persib Bandung 0-3 Lion City Sailors | Highlights',
    description: 'Shopee Cup',
    publishedAt: '2026-12-10T12:00:00Z',
  })

  assert.equal(result.qualifying, true)
  assert.ok(result.reasons.includes('Reverse scoreline found'))
})

test('a generic Persib highlight from another match fails', () => {
  const result = score(fixture(), {
    title: 'Persib Bandung vs Persija Jakarta | Match Highlights',
    description: '',
    publishedAt: '2026-12-11T00:00:00Z',
  })

  assert.equal(result.qualifying, false)
  assert.match(result.rejection ?? '', /Opponent/)
})

test('a previous meeting with the same opponent fails without fixture evidence', () => {
  const result = score(fixture(), {
    title: 'Lion City Sailors vs Persib Bandung | Shopee Cup 2025 Highlights',
    description: '',
    channelTitle: 'ASEAN United FC',
    publishedAt: '2027-01-05T00:00:00Z',
  })

  assert.equal(result.qualifying, false)
  assert.match(result.rejection ?? '', /different season/i)
})

test('prediction and preview videos fail', () => {
  const prediction = score(fixture(), {
    title: 'Prediksi Lion City Sailors vs Persib Bandung | Shopee Cup',
  })
  const preview = score(fixture(), {
    title: 'Preview: Lion City Sailors vs Persib Bandung',
  })

  assert.equal(prediction.qualifying, false)
  assert.equal(preview.qualifying, false)
})

test('line-up wording is rejected in titles and descriptions', () => {
  const byTitle = score(fixture(), {
    title: 'Lion City Sailors vs Persib Bandung | Line Up | Shopee Cup',
  })
  const byHyphen = score(fixture(), {
    title: 'Lion City Sailors vs Persib Bandung | Line-up | Shopee Cup',
  })
  const byDescription = score(fixture(), {
    title: 'Lion City Sailors 3-0 Persib Bandung | Shopee Cup Highlights',
    description: 'Starting line up for the match.',
  })

  assert.equal(byTitle.qualifying, false)
  assert.equal(byHyphen.qualifying, false)
  assert.equal(byDescription.qualifying, false)
})

test('preview or prediction wording in the description also fails', () => {
  const result = score(fixture(), {
    title: 'Lion City Sailors 3-0 Persib Bandung | Match Highlights | Shopee Cup',
    description: 'Preview and prediction for the match.',
  })

  assert.equal(result.qualifying, false)
  assert.match(result.rejection ?? '', /Description/)
})

test('full-match replays fail by title and by duration', () => {
  const byTitle = score(fixture(), {
    title: 'Full Match | Lion City Sailors 3-0 Persib Bandung',
  })
  const byDuration = score(fixture(), {
    title: 'Lion City Sailors 3-0 Persib Bandung | Match Highlights | Shopee Cup',
    durationSeconds: 110 * 60,
  })

  assert.equal(byTitle.qualifying, false)
  assert.equal(byDuration.qualifying, false)
  assert.match(byDuration.rejection ?? '', /full-match/i)
})

test('ISO, written, and numeric dates are normalized before matching', () => {
  const iso = score(fixture(), {
    title: 'Lion City Sailors 3-0 Persib Bandung | 2026-12-10 | Shopee Cup Highlights',
  })
  const written = score(fixture(), {
    title: 'Lion City Sailors 3-0 Persib Bandung | Shopee Cup Highlights',
    description: '10 December 2026',
  })
  const numeric = score(fixture(), {
    title: 'Lion City Sailors 3-0 Persib Bandung | Shopee Cup Highlights',
    description: '10 12 2026',
  })

  assert.ok(iso.reasons.includes('Exact match date found'))
  assert.ok(written.reasons.includes('Written match date found'))
  assert.ok(numeric.reasons.includes('Numeric match date found'))
})

test('a video without date, scoreline, or competition context fails', () => {
  const result = score(fixture(), {
    title: 'Lion City Sailors vs Persib Bandung | Highlights',
    description: '',
    publishedAt: '2026-12-10T12:00:00Z',
  })

  assert.equal(result.qualifying, false)
  assert.match(result.rejection ?? '', /No match date, scoreline, or competition context/)
})

test('a region restriction that still allows Indonesia passes verification', async () => {
  const target = fixture()
  const id = 'video000001'
  mockSearch(() => [searchItem(id)])
  mockVideos(
    new Map([
      [
        id,
        video(id, {
          contentDetails: {
            duration: 'PT10M',
            regionRestriction: { allowed: ['ID', 'SG'] },
          },
        }),
      ],
    ]),
  )

  const result = await search.findHighlightCandidates([target], emptyStore())

  assert.equal(result.preview.candidates.length, 1)
  assert.equal(result.preview.candidates[0].videoId, id)
})

test('a region restriction blocking Indonesia fails verification', async () => {
  const target = fixture()
  const id = 'video000002'
  mockSearch(() => [searchItem(id)])
  mockVideos(
    new Map([
      [
        id,
        video(id, {
          contentDetails: {
            duration: 'PT10M',
            regionRestriction: { blocked: ['ID'] },
          },
        }),
      ],
    ]),
  )

  const result = await search.findHighlightCandidates([target], emptyStore())

  assert.equal(result.preview.candidates.length, 0)
  assert.ok(
    result.preview.skipped.some((entry) => entry.reason === 'Video is blocked in Indonesia'),
  )
})

test('search asks for 25 results and does not impose a 45-day upper bound', async () => {
  const target = fixture()
  const captured: Array<{
    query: string
    maxResults?: number
    publishedAfter?: string
    publishedBefore?: string
  }> = []
  client.youtubeSearch = (async (options: Parameters<typeof client.youtubeSearch>[0]) => {
    captured.push(options)
    return []
  }) as typeof client.youtubeSearch
  mockVideos(new Map())

  await search.findHighlightCandidates([target], emptyStore())

  assert.equal(captured.length, 3, 'primary plus two fallbacks')
  assert.equal(captured[0].maxResults, 25)
  assert.equal(captured[0].publishedAfter, '2026-12-08T17:00:00.000Z')
  assert.equal(captured[0].publishedBefore, undefined)
})

test('the primary query is enough when it yields three valid candidates', async () => {
  const target = fixture()
  const ids = ['video000001', 'video000002', 'video000003']
  const { calls } = mockSearch(() => ids.map(searchItem))
  mockVideos(new Map(ids.map((id) => [id, video(id)])))

  const result = await search.findHighlightCandidates([target], emptyStore())

  assert.equal(result.preview.candidates.length, 3)
  assert.equal(result.preview.search.searched, 1)
  assert.equal(result.preview.search.searchCalls, 1)
  assert.deepEqual(calls, [buildSearchQueries(target)[0]])
})

test('fallbacks run only when needed and video ids are deduplicated', async () => {
  const target = fixture()
  const queries = buildSearchQueries(target)
  const [a, b, c] = ['video000011', 'video000012', 'video000013']
  const { calls } = mockSearch(({ query }) => {
    if (query === queries[0]) return []
    if (query === queries[1]) return [searchItem(a), searchItem(b)]
    return [searchItem(a), searchItem(c)]
  })
  const { calls: videoCalls } = mockVideos(
    new Map([
      [a, video(a)],
      [b, video(b)],
      [c, video(c)],
    ]),
  )

  const result = await search.findHighlightCandidates([target], emptyStore())

  assert.deepEqual(calls, queries)
  assert.deepEqual(videoCalls, [[a, b], [c]], 'each query only verifies unseen ids')
  assert.equal(result.preview.candidates.length, 3)
  assert.equal(result.preview.search.searchCalls, 3)
  assert.equal(new Set(result.preview.candidates.map((entry) => entry.videoId)).size, 3)
})

test('successful search requests count toward the attempted request budget', async () => {
  const targets = Array.from({ length: 15 }, (_, index) =>
    fixture({
      id: `fx-${index}`,
      opponent: `Opponent ${index}`,
      date: `2026-11-${String(index + 1).padStart(2, '0')}`,
      score: { persib: 1, opponent: 0 },
    }),
  )
  const { calls } = mockSearch(() => [])
  mockVideos(new Map())

  const result = await search.findHighlightCandidates(targets, emptyStore())

  assert.equal(calls.length, 12)
  assert.equal(result.preview.search.searchCalls, 12)
  assert.equal(result.preview.search.searched, 12)
  assert.equal(
    result.preview.skipped.filter((entry) => /Search limit/.test(entry.reason)).length,
    3,
  )
})

test('failed search requests consume a slot without marking the fixture searched', async () => {
  const target = fixture()
  const ids = ['video000031', 'video000032', 'video000033']
  let attempts = 0
  const { calls } = mockSearch(() => {
    attempts++
    if (attempts === 1) {
      throw new client.YoutubeApiError('Temporary search failure', 503)
    }
    return ids.map(searchItem)
  })
  mockVideos(new Map(ids.map((id) => [id, video(id)])))

  const result = await search.findHighlightCandidates([target], emptyStore())

  assert.equal(calls.length, 2, 'the failed primary is followed by one fallback')
  assert.equal(result.preview.search.searchCalls, 2, 'both requests count as attempts')
  assert.equal(
    result.preview.search.searched,
    1,
    'only the successful response marks the fixture searched',
  )
  assert.equal(result.preview.candidates.length, 3)
  assert.ok(
    result.preview.warnings.some((warning) => warning.includes('temporarily unavailable')),
  )
})

test('fallback searches cannot exceed the attempted request budget', async () => {
  const targets = Array.from({ length: 6 }, (_, index) =>
    fixture({
      id: `fallback-${index}`,
      opponent: `Opponent ${index}`,
      date: `2026-11-${String(index + 1).padStart(2, '0')}`,
      score: { persib: 1, opponent: 0 },
    }),
  )
  const { calls } = mockSearch(() => [])
  mockVideos(new Map())

  const result = await search.findHighlightCandidates(targets, emptyStore())

  assert.equal(calls.length, 12, 'primary and fallback requests share one budget')
  assert.ok(calls.length > targets.length, 'fallbacks actually ran before the cap')
  assert.equal(result.preview.search.searchCalls, 12)
  assert.equal(result.preview.search.searched, 6, 'each fixture had a successful primary query')
})

test('repeated failed search requests are capped at the attempted request limit', async () => {
  const targets = Array.from({ length: 15 }, (_, index) =>
    fixture({
      id: `failed-${index}`,
      opponent: `Opponent ${index}`,
      date: `2026-11-${String(index + 1).padStart(2, '0')}`,
      score: { persib: 1, opponent: 0 },
    }),
  )
  let attempts = 0
  client.youtubeSearch = (async () => {
    attempts++
    throw new client.YoutubeApiError('Temporary search failure', 503)
  }) as typeof client.youtubeSearch

  const result = await search.findHighlightCandidates(targets, emptyStore())

  assert.equal(attempts, 12, 'failed attempts stop at the hard request cap')
  assert.equal(result.preview.search.searchCalls, 12)
  assert.equal(result.preview.search.searched, 0, 'no response succeeded')
  assert.equal(result.preview.candidates.length, 0)
})

test('a quota error stops all further search attempts immediately', async () => {
  const retryAfter = '2099-01-01T00:00:00.000Z'
  const targets = Array.from({ length: 3 }, (_, index) =>
    fixture({
      id: `quota-${index}`,
      opponent: `Opponent ${index}`,
      date: `2026-11-${String(index + 10).padStart(2, '0')}`,
      score: { persib: 1, opponent: 0 },
    }),
  )
  let attempts = 0
  client.youtubeSearch = (async () => {
    attempts++
    throw new client.YoutubeQuotaError('Quota exhausted', retryAfter)
  }) as typeof client.youtubeSearch

  const result = await search.findHighlightCandidates(targets, emptyStore())

  assert.equal(attempts, 1, 'no fallback or later fixture is attempted after quota exhaustion')
  assert.equal(result.preview.search.searchCalls, 1)
  assert.equal(result.preview.search.searched, 0)
  assert.equal(result.preview.search.quotaExhaustedUntil, retryAfter)
  assert.equal(result.searchState.quotaExhaustedUntil, retryAfter)
})

test('manual and published fixtures are not searched or mutated', async () => {
  const manualFixture = fixture({ id: 'manual-1', date: '2026-12-09' })
  const publishedFixture = fixture({ id: 'published-1', date: '2026-12-08' })
  const openFixture = fixture({ id: 'open-1', date: '2026-12-07' })
  const store: HighlightStore = {
    highlights: {
      'manual-1': {
        fixtureId: 'manual-1',
        source: 'manual',
        status: 'published',
        videoId: 'video000021',
        url: 'https://www.youtube.com/watch?v=video000021',
        title: 'Manual highlight',
        channel: 'Manual URL',
        updatedAt: '2026-12-09T00:00:00Z',
      },
      'published-1': {
        fixtureId: 'published-1',
        source: 'youtube',
        status: 'published',
        videoId: 'video000022',
        url: 'https://www.youtube.com/watch?v=video000022',
        title: 'Published highlight',
        channel: 'PERSIB',
        updatedAt: '2026-12-08T00:00:00Z',
      },
    },
    searchState: {},
  }
  const before = JSON.stringify(store)
  const { calls } = mockSearch(() => [])
  mockVideos(new Map())

  const result = await search.findHighlightCandidates(
    [manualFixture, publishedFixture, openFixture],
    store,
  )

  assert.equal(result.preview.search.searched, 1, 'only the uncovered fixture is searched')
  assert.equal(result.preview.search.searchCalls, calls.length)
  assert.ok(calls.length >= 1 && calls.length <= 3, 'one fixture can only spend its own queries')
  assert.ok(
    result.preview.skipped.some((entry) => entry.reason === 'Manual highlight is locked'),
  )
  assert.ok(
    result.preview.skipped.some((entry) => entry.reason === 'Highlight is already published'),
  )
  assert.equal(JSON.stringify(store), before, 'preview never mutates the highlight store')
  assert.equal(result.preview.candidates.length, 0)
})
