import assert from 'node:assert/strict'
import { test } from 'node:test'
import type {
  HighlightCandidate,
  HighlightStore,
  PendingHighlights,
} from '../lib/highlights/types'
import type { RawFixture } from '../lib/types'
import { AUTO_REJECT_COOLDOWN_MS } from '../lib/highlights/validate'
import {
  EMPTY_SELECTION,
  approveCandidate,
  fixtureDecision,
  formatWib,
  groupCandidatesByFixture,
  rejectFixture,
  selectionCounts,
  setManualUrl,
  undoRejectFixture,
} from '../lib/highlights/selection'

process.env.YOUTUBE_API_KEY = 'test-only-key'

const client = require('../lib/youtube/client') as typeof import('../lib/youtube/client')
client.youtubeSearch = (async () => []) as typeof client.youtubeSearch
client.youtubeVideos = (async () => []) as typeof client.youtubeVideos

const search = require('../lib/highlights/search') as typeof import('../lib/highlights/search')
search.verifyManualVideos = (async (ids: string[]) =>
  Object.fromEntries(
    ids.map((id) => [id, { ok: false, reason: 'Verification is stubbed in this test' }]),
  )) as typeof search.verifyManualVideos

const store = require('../lib/highlights/store') as typeof import('../lib/highlights/store')

function candidate(fixtureId: string, videoId: string, title: string): HighlightCandidate {
  return {
    id: `${fixtureId}:${videoId}`,
    fixtureId,
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title,
    channel: 'Test Channel',
    publishedAt: '2026-11-30T00:00:00Z',
    durationSeconds: 120,
    queryHash: 'test-hash',
    score: 80,
    reasons: [],
  }
}

const fx1a = candidate('fx-1', 'video001abc', 'Persib vs Persita highlights')
const fx1b = candidate('fx-1', 'video002abc', 'Extended Persib vs Persita highlights')
const fx1c = candidate('fx-1', 'video003abc', 'Persita vs Persib full highlights')
const fx2a = candidate('fx-2', 'video004abc', 'Persib vs Arema highlights')
const allCandidates = [fx1a, fx1b, fx1c, fx2a]

const signed: PendingHighlights = {
  baseSource: 'github',
  baseSha: 'base-sha',
  candidates: allCandidates,
  manualTargets: [
    { fixtureId: 'fx-1', label: 'SL · Persita', competition: 'SL', date: '2026-11-29' },
    { fixtureId: 'fx-2', label: 'SL · Arema', competition: 'SL', date: '2026-12-06' },
  ],
  operations: [],
}

test('candidates are grouped by fixture without losing order', () => {
  const groups = groupCandidatesByFixture(allCandidates)

  assert.equal(groups.length, 2)
  assert.equal(groups[0].fixtureId, 'fx-1')
  assert.deepEqual(
    groups[0].candidates.map((item) => item.id),
    [fx1a.id, fx1b.id, fx1c.id],
  )
  assert.equal(groups[1].fixtureId, 'fx-2')
})

test('approving one of three candidates produces exactly one publish-auto', async () => {
  const selection = approveCandidate(EMPTY_SELECTION, fx1b)
  const result = await store.operationsFromSelection(signed, selection)

  assert.deepEqual(selectionCounts(selection), { approved: 1, rejected: 0, manual: 0 })
  assert.equal(result.operations.length, 1)
  assert.equal(result.operations[0].fixtureId, 'fx-1')
  assert.equal(result.operations[0].action, 'publish-auto')
  assert.equal(result.operations[0].videoId, fx1b.videoId)
})

test('approving another candidate replaces the previous choice for that fixture', async () => {
  const first = approveCandidate(EMPTY_SELECTION, fx1a)
  const second = approveCandidate(first, fx1c)
  const result = await store.operationsFromSelection(signed, second)

  assert.deepEqual(second.approvedCandidateIds, [fx1c.id])
  assert.equal(result.operations.length, 1)
  assert.equal(result.operations[0].videoId, fx1c.videoId)
})

test('rejecting a fixture rejects all of its candidates and leaves other fixtures alone', async () => {
  const selection = rejectFixture(EMPTY_SELECTION, 'fx-1')
  const result = await store.operationsFromSelection(signed, selection)

  assert.deepEqual(selection.rejectedFixtureIds, ['fx-1'])
  assert.equal(result.operations.length, 1)
  assert.equal(result.operations[0].fixtureId, 'fx-1')
  assert.equal(result.operations[0].action, 'reject')
  assert.equal(result.operations[0].reason, store.REJECT_REASON)

  const merged = store.mergeHighlightOperations(
    { highlights: {} },
    result.operations,
    new Date('2026-11-30T00:00:00Z'),
  )
  assert.equal(merged.store.highlights['fx-1'].status, 'rejected')
  assert.equal(merged.store.highlights['fx-2'], undefined)
})

test('undoing a preview reject removes the decision without creating an operation', async () => {
  const rejected = rejectFixture(EMPTY_SELECTION, 'fx-1')
  const undone = undoRejectFixture(rejected, 'fx-1')
  const result = await store.operationsFromSelection(signed, undone)

  assert.deepEqual(undone, EMPTY_SELECTION)
  assert.equal(result.operations.length, 0)
})

test('undo never shortens or removes a cooldown already stored on the server', () => {
  const now = new Date('2026-11-30T00:00:00Z')
  const stored: HighlightStore = {
    highlights: {
      'fx-1': {
        fixtureId: 'fx-1',
        source: 'youtube',
        status: 'rejected',
        updatedAt: now.toISOString(),
        nextSearchAfter: '2026-12-14T00:00:00Z',
        reason: store.REJECT_REASON,
      },
    },
  }

  const undone = undoRejectFixture(rejectFixture(EMPTY_SELECTION, 'fx-1'), 'fx-1')
  const merged = store.mergeHighlightOperations(stored, [], now)

  assert.deepEqual(undone, EMPTY_SELECTION)
  assert.equal(merged.applied, 0)
  assert.equal(merged.store.highlights['fx-1'].nextSearchAfter, '2026-12-14T00:00:00Z')
  assert.equal(merged.store.highlights['fx-1'].status, 'rejected')
})

test('both publish-auto and reject keep the 14-day cooldown', () => {
  const now = new Date('2026-11-30T00:00:00Z')

  const approved = store.mergeHighlightOperations(
    { highlights: {} },
    [
      {
        fixtureId: 'fx-1',
        action: 'publish-auto',
        source: 'youtube',
        videoId: fx1a.videoId,
        url: fx1a.url,
        title: fx1a.title,
        channel: fx1a.channel,
      },
    ],
    now,
  )
  const rejected = store.mergeHighlightOperations(
    { highlights: {} },
    [{ fixtureId: 'fx-2', action: 'reject', source: 'youtube' }],
    now,
  )

  assert.equal(
    Date.parse(approved.store.highlights['fx-1'].nextSearchAfter ?? '') - now.getTime(),
    AUTO_REJECT_COOLDOWN_MS,
  )
  assert.equal(
    Date.parse(rejected.store.highlights['fx-2'].nextSearchAfter ?? '') - now.getTime(),
    AUTO_REJECT_COOLDOWN_MS,
  )
  assert.equal(AUTO_REJECT_COOLDOWN_MS, 14 * 24 * 60 * 60 * 1000)
})

test('manual URL still wins over approval and rejection', async () => {
  const selection = setManualUrl(
    rejectFixture(approveCandidate(EMPTY_SELECTION, fx1a), 'fx-1'),
    'fx-1',
    'https://www.youtube.com/watch?v=validvideo1',
  )
  const result = await store.operationsFromSelection(signed, selection)

  assert.equal(result.operations.length, 1)
  assert.equal(result.operations[0].fixtureId, 'fx-1')
  assert.equal(result.operations[0].action, 'publish-manual')
  assert.equal(result.operations[0].videoId, 'validvideo1')
})

test('reject fallback and generated operation share one reason constant', async () => {
  assert.equal(store.REJECT_REASON, 'All candidates rejected for this fixture')

  const merged = store.mergeHighlightOperations(
    { highlights: {} },
    [{ fixtureId: 'fx-2', action: 'reject', source: 'youtube' }],
    new Date('2026-11-30T00:00:00Z'),
  )
  assert.equal(merged.store.highlights['fx-2'].reason, store.REJECT_REASON)

  const result = await store.operationsFromSelection(
    signed,
    rejectFixture(EMPTY_SELECTION, 'fx-1'),
  )
  assert.equal(result.operations[0].reason, store.REJECT_REASON)
})

test('a new preview resets every decision and counter', () => {
  const dirty = setManualUrl(
    rejectFixture(approveCandidate(EMPTY_SELECTION, fx1a), 'fx-2'),
    'fx-1',
    'https://www.youtube.com/watch?v=validvideo1',
  )

  assert.deepEqual(selectionCounts(dirty), { approved: 1, rejected: 1, manual: 1 })
  assert.deepEqual(selectionCounts(EMPTY_SELECTION), { approved: 0, rejected: 0, manual: 0 })

  const decision = fixtureDecision({
    fixtureId: 'fx-1',
    candidates: [fx1a, fx1b, fx1c],
    selection: EMPTY_SELECTION,
  })
  assert.equal(decision.state, 'undecided')
})

test('status distinguishes preview rejection from an existing stored cooldown', () => {
  const previewReject = fixtureDecision({
    fixtureId: 'fx-1',
    candidates: [fx1a, fx1b],
    selection: rejectFixture(EMPTY_SELECTION, 'fx-1'),
  })
  assert.equal(previewReject.state, 'rejected')
  assert.equal(previewReject.isPreviewReject, true)
  assert.equal(previewReject.cooldownUntil, undefined)

  const storedCooldown = fixtureDecision({
    fixtureId: 'fx-1',
    candidates: [fx1a, fx1b],
    selection: EMPTY_SELECTION,
    cooldownUntil: '2026-12-14T05:06:08.592Z',
  })
  assert.equal(storedCooldown.state, 'rejected')
  assert.equal(storedCooldown.isPreviewReject, false)
  assert.equal(storedCooldown.cooldownUntil, '2026-12-14T05:06:08.592Z')
})

test('stored cooldown is surfaced on skipped results and formatted in WIB', async () => {
  const fixture: RawFixture = {
    id: 'fx-1',
    competition: 'SL',
    round: 'Pekan 11',
    date: '2026-11-30',
    kickoff: '15:30',
    kickoffConfirmed: true,
    opponent: 'Persita Tangerang',
    venueType: 'away',
    stadium: 'Stadion',
    status: 'finished',
    score: { persib: 1, opponent: 2 },
    sourceKey: 'ileague',
    verifiedAt: '2026-11-30',
  }
  const cooldownUntil = '2026-12-14T05:06:08.592Z'
  const result = await search.findHighlightCandidates(
    [fixture],
    {
      highlights: {
        'fx-1': {
          fixtureId: 'fx-1',
          source: 'youtube',
          status: 'rejected',
          updatedAt: '2026-11-30T05:06:08.592Z',
          nextSearchAfter: cooldownUntil,
          reason: store.REJECT_REASON,
        },
      },
      searchState: {},
    },
  )

  const skipped = result.preview.skipped.find((item) => item.fixtureId === 'fx-1')
  assert.equal(skipped?.nextSearchAfter, cooldownUntil)
  assert.equal(result.preview.candidates.length, 0)
  assert.equal(formatWib(cooldownUntil), '14 Des 2026 12:06 WIB')
})
