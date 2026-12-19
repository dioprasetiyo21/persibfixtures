import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import type { HighlightCandidate, HighlightPreview, HighlightSearchState } from '../lib/highlights/types'
import type { Dataset, SourceMatch, SourceReport, ProposedChange, SyncKind } from '../lib/sync/types'
import type { RawFixture } from '../lib/types'

const github = require('../lib/sync/github') as typeof import('../lib/sync/github')
const sources = require('../lib/sync/sources') as typeof import('../lib/sync/sources')
const plan = require('../lib/sync/plan') as typeof import('../lib/sync/plan')
const eligibility = require('../lib/highlights/eligibility') as typeof import('../lib/highlights/eligibility')
const search = require('../lib/highlights/search') as typeof import('../lib/highlights/search')
const store = require('../lib/highlights/store') as typeof import('../lib/highlights/store')
const scoreSources = require('../lib/score-sources') as typeof import('../lib/score-sources')
const selection = require('../lib/highlights/selection') as typeof import('../lib/highlights/selection')

const report: SourceReport = {
  name: 'Official source',
  url: 'https://example.test',
  ok: true,
  found: 0,
  total: 0,
  weeks: [],
  unavailableWeeks: [],
  durationMs: 1,
}

function fixture(overrides: Partial<RawFixture> = {}): RawFixture {
  return {
    id: 'fx-1',
    competition: 'SL',
    round: 'Putaran 1 · Pekan 1',
    date: '2026-12-01',
    kickoff: '19:00',
    kickoffConfirmed: true,
    opponent: 'PSM Makassar',
    venueType: 'home',
    stadium: 'Stadion Gelora Bandung Lautan Api',
    status: 'scheduled',
    sourceKey: 'ileague',
    verifiedAt: '2026-12-01',
    ...overrides,
  }
}

function sourceRow(overrides: Partial<SourceMatch> = {}): SourceMatch {
  return {
    source: 'Official source',
    sourceUrl: 'https://example.test',
    competition: 'SL',
    week: 1,
    date: '2026-12-01',
    kickoff: '19:00',
    homeTeam: 'Persib Bandung',
    awayTeam: 'PSM Makassar',
    homeScore: 2,
    awayScore: 1,
    status: 'finished',
    stadium: 'Stadion Gelora Bandung Lautan Api',
    sourceMatchId: 'match-1',
    ...overrides,
  }
}

function proposedChange(overrides: Partial<ProposedChange> = {}): ProposedChange {
  return {
    fixtureId: 'fx-1',
    kind: 'update',
    competition: 'SL',
    round: 'Putaran 1 · Pekan 1',
    opponent: 'PSM Makassar',
    home: 'Persib Bandung',
    away: 'PSM Makassar',
    status: 'finished',
    source: { name: 'Official source', url: 'https://example.test' },
    sourceMatchId: 'match-1',
    week: 1,
    verifiedAt: '2026-12-18',
    changes: [{ field: 'score', label: 'Score', from: null, to: '2–1' }],
    warnings: [],
    set: { score: { persib: 2, opponent: 1 }, status: 'finished', verifiedAt: '2026-12-18' },
    ...overrides,
  }
}

function candidate(fixtureId = 'fx-1'): HighlightCandidate {
  return {
    id: `${fixtureId}:video000001`,
    fixtureId,
    videoId: 'video000001',
    url: 'https://www.youtube.com/watch?v=video000001',
    title: 'Persib 2-1 PSM Makassar | Highlights',
    channel: 'PERSIB',
    publishedAt: '2026-12-01T15:00:00Z',
    durationSeconds: 600,
    queryHash: 'hash',
    score: 80,
    reasons: ['Both teams mentioned'],
  }
}

function discoveryResult(overrides: Partial<HighlightPreview> = {}): {
  preview: HighlightPreview
  searchState: HighlightSearchState
} {
  return {
    searchState: { lastSearchAt: '2026-12-18T00:00:00Z' },
    preview: {
      candidates: [],
      manualTargets: [],
      skipped: [],
      warnings: [],
      searchStateChanged: false,
      search: { enabled: true, checked: 0, searched: 0, skipped: 0 },
      ...overrides,
    },
  }
}

let currentDataset: Dataset
let currentMatches: SourceMatch[]
let currentPlanChanges: ProposedChange[]
let discoveryImpl: () => Promise<ReturnType<typeof discoveryResult>>
let discoveryCalls: number
let discoveryInputs: RawFixture[][]
let collectKinds: SyncKind[]
let sourceFetchCalls: number
let highlightStore: {
  store: { highlights: Record<string, never> }
  sha: string | null
  source: 'github' | 'raw' | 'local'
}

beforeEach(() => {
  currentDataset = {
    meta: {} as Dataset['meta'],
    sources: {},
    fixtures: [fixture()],
  }
  currentMatches = []
  currentPlanChanges = []
  discoveryImpl = async () => discoveryResult()
  discoveryCalls = 0
  discoveryInputs = []
  collectKinds = []
  sourceFetchCalls = 0
  highlightStore = { store: { highlights: {} }, sha: 'hl-sha', source: 'local' }
})

github.readDataset = (async () => ({
  dataset: currentDataset,
  sha: 'base-sha',
  source: 'local',
})) as never
sources.collectSourceMatches = (async (kind: SyncKind) => {
  collectKinds.push(kind)
  return { matches: currentMatches, reports: [report] }
}) as never
plan.buildPlan = (() => ({
  changes: currentPlanChanges,
  skipped: [],
  checked: 0,
  unchanged: 0,
})) as never
store.readHighlightStore = (async () => highlightStore) as never
search.findHighlightCandidates = (async (fixtures: RawFixture[]) => {
  discoveryCalls++
  discoveryInputs.push(fixtures)
  return discoveryImpl()
}) as never
scoreSources.fetchSourceMatches = (async () => {
  sourceFetchCalls++
  return { matches: [], reports: [] }
}) as never

const run = require('../lib/sync/run') as typeof import('../lib/sync/run')
const pending = require('../lib/sync/pending') as typeof import('../lib/sync/pending')

test('Refresh Scores runs Highlight Discovery even without score changes', async () => {
  const preview = await run.runPreview('scores')

  assert.deepEqual(collectKinds, ['scores'])
  assert.equal(discoveryCalls, 1, 'discovery runs on every scores refresh')
  assert.equal(preview.highlights, undefined, 'nothing to show when discovery finds no work')
  assert.equal(preview.token, '')
})

test('Refresh Schedule remains schedule-only and never calls Highlight Discovery', async () => {
  const preview = await run.runPreview('schedule')

  assert.deepEqual(collectKinds, ['schedule'])
  assert.equal(discoveryCalls, 0, 'schedule refresh must not run YouTube discovery')
  assert.equal(preview.highlights, undefined)
  assert.equal(preview.kind, 'schedule')
})

test('Discovery receives projected fixtures and the original dataset is not mutated', async () => {
  currentDataset.fixtures = [fixture()]
  currentPlanChanges = [proposedChange()]
  // The source date is far from the stored date, so the score overlay cannot
  // mark this fixture finished: only the projected plan can.
  currentMatches = [sourceRow({ date: '2026-12-20' })]
  const before = JSON.stringify(currentDataset)

  await run.runPreview('scores')

  assert.equal(JSON.stringify(currentDataset), before, 'preview never mutates the source dataset')
  assert.equal(discoveryInputs.length, 1)
  const projected = discoveryInputs[0].find((entry) => entry.id === 'fx-1')
  assert.ok(projected, 'the fixture reached discovery')
  assert.equal(projected.status, 'finished', 'pending score status is projected')
  assert.deepEqual(projected.score, { persib: 2, opponent: 1 }, 'pending score is projected')
  assert.equal(sourceFetchCalls, 0, 'discovery reuses the score scrape instead of fetching again')
})

test('Discovery failure never discards valid score changes', async () => {
  currentPlanChanges = [proposedChange()]
  discoveryImpl = async () => {
    throw new Error('YouTube is down')
  }

  const preview = await run.runPreview('scores')

  assert.equal(preview.changes.length, 1, 'score change survives a discovery failure')
  assert.ok(preview.warnings.some((warning) => /Automatic highlight preview failed/.test(warning)))
  assert.ok(preview.token, 'the score preview can still be confirmed')
  const parsed = pending.readPending(preview.token)
  assert.equal(parsed.ok, true)
  if (parsed.ok) assert.equal(parsed.payload.changes.length, 1)
})

test('Manual-target-only availability does not open a preview', async () => {
  discoveryImpl = async () =>
    discoveryResult({
      manualTargets: [
        { fixtureId: 'fx-1', label: 'SL · PSM Makassar · 2026-12-01', competition: 'SL', date: '2026-12-01' },
      ],
    })

  const preview = await run.runPreview('scores')

  assert.equal(preview.token, '', 'manual targets alone issue no confirmation token')
  assert.equal(selection.hasHighlightWork(preview.highlights), false)
  assert.equal(
    selection.hasHighlightOptions(preview.highlights),
    true,
    'manual targets remain available to the dialog',
  )
})

test('A highlight candidate alone opens the preview and keeps manual targets available', async () => {
  discoveryImpl = async () =>
    discoveryResult({
      candidates: [candidate()],
      manualTargets: [
        { fixtureId: 'fx-2', label: 'SL · Arema FC · 2026-12-02', competition: 'SL', date: '2026-12-02' },
      ],
    })

  const preview = await run.runPreview('scores')

  assert.ok(preview.token, 'a candidate opens the preview without score changes')
  const parsed = pending.readPending(preview.token)
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.payload.changes.length, 0)
    assert.equal(parsed.payload.highlights?.candidates.length, 1)
    assert.equal(
      parsed.payload.highlights?.manualTargets.length,
      1,
      'manual targets survive candidate-only work',
    )
  }
})

test('Search-state changes alone keep manual targets in the signed preview', async () => {
  discoveryImpl = async () =>
    discoveryResult({
      manualTargets: [
        { fixtureId: 'fx-2', label: 'SL · Arema FC · 2026-12-02', competition: 'SL', date: '2026-12-02' },
      ],
      searchStateChanged: true,
    })

  const preview = await run.runPreview('scores')

  assert.ok(preview.token, 'search-state work opens the preview without score changes')
  const parsed = pending.readPending(preview.token)
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.payload.changes.length, 0)
    assert.equal(parsed.payload.highlights?.manualTargets.length, 1)
    assert.equal(parsed.payload.highlights?.searchState?.lastSearchAt, '2026-12-18T00:00:00Z')
  }
})

test('Combined preview carries score changes and highlight candidates in one token', async () => {
  currentPlanChanges = [proposedChange()]
  discoveryImpl = async () => discoveryResult({ candidates: [candidate()] })

  const preview = await run.runPreview('scores')

  assert.equal(preview.changes.length, 1)
  assert.equal(preview.highlights?.candidates.length, 1)
  assert.ok(preview.token)
  const parsed = pending.readPending(preview.token)
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.payload.changes.length, 1)
    assert.equal(parsed.payload.highlights?.candidates.length, 1)
  }
})

test('Manual URL targets are signed when a preview is already open for score changes', async () => {
  currentPlanChanges = [proposedChange()]
  discoveryImpl = async () =>
    discoveryResult({
      manualTargets: [
        { fixtureId: 'fx-1', label: 'SL · PSM Makassar · 2026-12-01', competition: 'SL', date: '2026-12-01' },
      ],
    })

  const preview = await run.runPreview('scores')

  assert.ok(preview.token, 'score changes open the preview')
  const parsed = pending.readPending(preview.token)
  assert.equal(parsed.ok, true)
  if (parsed.ok) assert.equal(parsed.payload.highlights?.manualTargets.length, 1)
})

test('Finished fixtures stay eligible while scheduled, tentative, and postponed fixtures do not', async () => {
  const fixtures = [
    fixture({ id: 'finished-1', status: 'finished', score: { persib: 1, opponent: 0 } }),
    fixture({ id: 'scheduled-1', status: 'scheduled' }),
    fixture({ id: 'tentative-1', status: 'tentative' }),
    fixture({ id: 'postponed-1', status: 'postponed' }),
  ]

  const finished = await eligibility.effectiveFinishedFixtures(fixtures, { matches: [] })

  assert.deepEqual(
    finished.map((entry) => entry.id),
    ['finished-1'],
    'only finished fixtures are searchable',
  )
  assert.equal(sourceFetchCalls, 0, 'supplied matches skip the source fetch')
})
