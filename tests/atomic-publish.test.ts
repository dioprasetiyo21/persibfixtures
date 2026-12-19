import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import type { HighlightOperation, HighlightStore, StoredHighlight } from '../lib/highlights/types'
import type { GithubConfig } from '../lib/sync/config'
import type { Dataset, PendingPayload } from '../lib/sync/types'

const config = require('../lib/sync/config') as typeof import('../lib/sync/config')
const datasetModule = require('../lib/sync/dataset') as typeof import('../lib/sync/dataset')
const github = require('../lib/sync/github') as typeof import('../lib/sync/github')
const publish = require('../lib/sync/publish') as typeof import('../lib/sync/publish')
const validate = require('../lib/highlights/validate') as typeof import('../lib/highlights/validate')

const FIXTURES_PATH = config.githubConfig().path
const HIGHLIGHTS_PATH = config.highlightsConfig().path

function baseDataset(): Dataset {
  return {
    meta: {
      club: 'Persib Bandung',
      season: '2026/27',
      seasonStart: '2026-08-01',
      seasonEnd: '2027-05-31',
      timezone: 'Asia/Jakarta',
      lastUpdated: '2026-12-01T00:00:00+07:00',
      notes: '',
    },
    sources: {},
    fixtures: [
      {
        id: 'sl-01',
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
      },
    ],
  }
}

function baseStore(
  highlights: HighlightStore['highlights'] = {},
  searchState: HighlightStore['searchState'] = {},
): HighlightStore {
  return { highlights, searchState }
}

function storedHighlight(overrides: Partial<StoredHighlight> = {}): StoredHighlight {
  return {
    fixtureId: 'sl-01',
    source: 'youtube',
    status: 'published',
    videoId: 'published01',
    url: 'https://www.youtube.com/watch?v=published01',
    title: 'Published highlight',
    channel: 'YouTube',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  }
}

function scoreChange(): PendingPayload['changes'][number] {
  return {
    fixtureId: 'sl-01',
    kind: 'update',
    set: { score: { persib: 2, opponent: 1 }, status: 'finished' },
    verifiedAt: '2026-12-18',
    source: { name: 'Official source', url: 'https://example.test' },
    sourceMatchId: 'match-1',
    week: 1,
    competition: 'SL',
    label: 'Persib Bandung vs PSM Makassar',
  }
}

function pendingWith(overrides: Partial<PendingPayload> = {}): PendingPayload {
  return {
    v: 1,
    kind: 'scores',
    exp: Date.now() + 60_000,
    iat: Date.now(),
    baseSha: 'preview-file-sha',
    changes: [],
    ...overrides,
  }
}

function pendingHighlights(
  overrides: Partial<NonNullable<PendingPayload['highlights']>> = {},
): NonNullable<PendingPayload['highlights']> {
  return {
    baseSource: 'github',
    baseSha: 'preview-highlight-sha',
    candidates: [],
    manualTargets: [],
    operations: [],
    ...overrides,
  }
}

function manualOperation(fixtureId = 'sl-02', videoId = 'video000001'): HighlightOperation {
  return {
    fixtureId,
    action: 'publish-manual',
    source: 'manual',
    videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title: 'Match highlights',
    channel: 'Manual URL',
  }
}

interface Snapshot {
  fixtures: string
  highlights: string | null
}

interface PublishState {
  heads: string[]
  snapshots: Snapshot[]
  headCalls: number
  refReads: Array<{ path: string; ref: string }>
  blobs: Array<{ cfg: GithubConfig; content: string }>
  trees: Array<{ baseTree: string; entries: Array<{ path: string; sha: string }> }>
  commits: Array<{ message: string; tree: string; parents: string[] }>
  refs: string[]
  refFailures: number
  blobError?: Error
  treeError?: Error
  commitError?: Error
}

let state: PublishState

beforeEach(() => {
  state = {
    heads: ['head-1'],
    snapshots: [
      {
        fixtures: datasetModule.serializeDataset(baseDataset()),
        highlights: validate.serializeHighlightStore(baseStore()),
      },
    ],
    headCalls: 0,
    refReads: [],
    blobs: [],
    trees: [],
    commits: [],
    refs: [],
    refFailures: 0,
  }

  github.resolveBranchHead = (async () => {
    const head = state.heads[Math.min(state.headCalls, state.heads.length - 1)]
    state.headCalls++
    return head
  }) as never

  github.readCommitTree = (async (_cfg: GithubConfig, sha: string) => `tree-${sha}`) as never

  github.readFileAtRef = (async (_cfg: GithubConfig, path: string, ref: string) => {
    state.refReads.push({ path, ref })
    const index = state.heads.indexOf(ref)
    const snapshot = state.snapshots[index]
    if (!snapshot) return null
    if (path === FIXTURES_PATH) return { content: snapshot.fixtures, sha: `fixture-file-${index}` }
    if (path === HIGHLIGHTS_PATH) {
      return snapshot.highlights === null
        ? null
        : { content: snapshot.highlights, sha: `highlight-file-${index}` }
    }
    return null
  }) as never

  github.createBlob = (async (cfg: GithubConfig, content: string) => {
    if (state.blobError) throw state.blobError
    state.blobs.push({ cfg, content })
    return `blob-${state.blobs.length}`
  }) as never

  github.createTree = (async (
    _cfg: GithubConfig,
    baseTree: string,
    entries: Array<{ path: string; sha: string }>,
  ) => {
    if (state.treeError) throw state.treeError
    state.trees.push({ baseTree, entries })
    return `new-tree-${state.trees.length}`
  }) as never

  github.createCommit = (async (
    _cfg: GithubConfig,
    args: { message: string; tree: string; parents: string[] },
  ) => {
    if (state.commitError) throw state.commitError
    state.commits.push(args)
    const n = state.commits.length
    return { sha: `new-commit-${n}`, url: `https://github.test/commit/new-commit-${n}`, message: args.message }
  }) as never

  github.updateBranchRef = (async (_cfg: GithubConfig, sha: string) => {
    state.refs.push(sha)
    if (state.refFailures > 0) {
      state.refFailures--
      throw new github.ShaConflictError()
    }
  }) as never
})

test('both files changed produce two blobs, one tree, one commit and one ref update', async () => {
  const outcome = await publish.publishPending({
    pending: pendingWith({
      changes: [scoreChange()],
      highlights: pendingHighlights({ searchState: { lastSearchAt: '2026-12-18T01:00:00Z' } }),
    }),
    operations: [manualOperation()],
  })

  assert.equal(outcome.committed, true)
  assert.equal(state.blobs.length, 2)
  assert.equal(state.trees.length, 1)
  assert.equal(state.trees[0].baseTree, 'tree-head-1')
  assert.deepEqual(state.trees[0].entries.map((entry) => entry.path), [FIXTURES_PATH, HIGHLIGHTS_PATH])
  assert.equal(state.commits.length, 1)
  assert.deepEqual(state.commits[0].parents, ['head-1'])
  assert.equal(state.commits[0].tree, 'new-tree-1')
  assert.deepEqual(state.refs, ['new-commit-1'])
  assert.equal(outcome.commit?.sha, 'new-commit-1')
  assert.equal(outcome.commit?.url, 'https://github.test/commit/new-commit-1')
  assert.match(outcome.commit?.message ?? '', /scores and highlights \(1 fixture, 1 highlight\)/)
  assert.equal(outcome.files[0].action, 'changed')
  assert.equal(outcome.files[1].action, 'changed')
  assert.equal(outcome.files[0].sha, 'blob-1')
  assert.equal(outcome.files[1].sha, 'blob-2')
  assert.equal(outcome.applied, 1)
  assert.equal(outcome.highlightsApplied, 1)
  assert.match(state.blobs[0].content, /"score":\{"persib":2,"opponent":1\}/)
  assert.match(state.blobs[1].content, /video000001/)
  assert.deepEqual(
    state.refReads,
    [
      { path: FIXTURES_PATH, ref: 'head-1' },
      { path: HIGHLIGHTS_PATH, ref: 'head-1' },
    ],
    'both files are read from the same resolved head commit',
  )
})

test('the preview file blob SHA is never used as a parent or base tree', async () => {
  const outcome = await publish.publishPending({
    pending: pendingWith({ changes: [scoreChange()] }),
    operations: [],
  })

  assert.equal(outcome.committed, true)
  assert.notEqual(state.trees[0].baseTree, 'preview-file-sha')
  assert.notEqual(state.commits[0].parents[0], 'preview-file-sha')
  assert.equal(state.trees[0].baseTree, 'tree-head-1')
  assert.equal(state.commits[0].parents[0], 'head-1')
  assert.equal(outcome.files[1].sha, 'highlight-file-0')
})

test('fixtures-only change creates one blob and one tree entry', async () => {
  const outcome = await publish.publishPending({
    pending: pendingWith({ changes: [scoreChange()] }),
    operations: [],
  })

  assert.equal(outcome.committed, true)
  assert.equal(state.blobs.length, 1)
  assert.deepEqual(state.trees[0].entries.map((entry) => entry.path), [FIXTURES_PATH])
  assert.equal(state.commits[0].message, 'Update Persib match scores (1 fixture)')
  assert.equal(outcome.files[0].action, 'changed')
  assert.equal(outcome.files[1].action, 'unchanged')
})

test('highlights-only change creates one blob and one tree entry', async () => {
  const outcome = await publish.publishPending({
    pending: pendingWith({ changes: [], highlights: pendingHighlights() }),
    operations: [manualOperation()],
  })

  assert.equal(outcome.committed, true)
  assert.equal(state.blobs.length, 1)
  assert.deepEqual(state.trees[0].entries.map((entry) => entry.path), [HIGHLIGHTS_PATH])
  assert.equal(state.commits[0].message, 'Update Persib match highlights (1 highlight)')
  assert.equal(outcome.files[0].action, 'unchanged')
  assert.equal(outcome.files[1].action, 'changed')
  assert.equal(outcome.highlightsApplied, 1)
})

test('no actual changes perform no publishing API calls', async () => {
  const dataset = baseDataset()
  dataset.fixtures[0].status = 'finished'
  dataset.fixtures[0].score = { persib: 2, opponent: 1 }
  state.snapshots[0].fixtures = datasetModule.serializeDataset(dataset)

  const outcome = await publish.publishPending({
    pending: pendingWith({ changes: [scoreChange()] }),
    operations: [],
  })

  assert.equal(outcome.committed, false)
  assert.equal(outcome.commit, null)
  assert.equal(state.blobs.length, 0)
  assert.equal(state.trees.length, 0)
  assert.equal(state.commits.length, 0)
  assert.equal(state.refs.length, 0)
  assert.equal(outcome.files[0].action, 'unchanged')
  assert.equal(outcome.files[1].action, 'unchanged')
})

test('unchanged search state alone performs no publishing API calls', async () => {
  state.snapshots[0].highlights = validate.serializeHighlightStore(
    baseStore({}, { lastSearchAt: '2026-12-18T01:00:00Z' }),
  )

  const outcome = await publish.publishPending({
    pending: pendingWith({
      changes: [],
      highlights: pendingHighlights({ searchState: { lastSearchAt: '2026-12-18T01:00:00Z' } }),
    }),
    operations: [],
  })

  assert.equal(outcome.committed, false)
  assert.equal(state.blobs.length, 0)
  assert.equal(state.trees.length, 0)
  assert.equal(state.commits.length, 0)
  assert.equal(state.refs.length, 0)
})

test('a blob failure prevents tree, commit and ref update', async () => {
  state.blobError = new github.GithubError('blob failed', 'github_error', 502)

  await assert.rejects(
    publish.publishPending({ pending: pendingWith({ changes: [scoreChange()] }), operations: [] }),
    /blob failed/,
  )
  assert.equal(state.trees.length, 0)
  assert.equal(state.commits.length, 0)
  assert.equal(state.refs.length, 0)
})

test('a tree failure prevents commit and ref update', async () => {
  state.treeError = new github.GithubError('tree failed', 'github_error', 502)

  await assert.rejects(
    publish.publishPending({ pending: pendingWith({ changes: [scoreChange()] }), operations: [] }),
    /tree failed/,
  )
  assert.equal(state.commits.length, 0)
  assert.equal(state.refs.length, 0)
})

test('a commit failure prevents the ref update', async () => {
  state.commitError = new github.GithubError('commit failed', 'github_error', 502)

  await assert.rejects(
    publish.publishPending({ pending: pendingWith({ changes: [scoreChange()] }), operations: [] }),
    /commit failed/,
  )
  assert.equal(state.refs.length, 0)
})

test('a non-fast-forward ref update retries from a completely fresh snapshot', async () => {
  state.heads = ['head-1', 'head-2']
  state.refFailures = 1
  state.snapshots = [
    {
      fixtures: datasetModule.serializeDataset(baseDataset()),
      highlights: validate.serializeHighlightStore(
        baseStore({}, { lastSearchAt: '2026-12-18T00:00:00Z' }),
      ),
    },
    {
      fixtures: datasetModule.serializeDataset({
        ...baseDataset(),
        fixtures: [{ ...baseDataset().fixtures[0], notes: 'concurrent note' }],
      }),
      highlights: validate.serializeHighlightStore(
        baseStore({ 'sl-03': storedHighlight({ fixtureId: 'sl-03' }) }, { lastSearchAt: '2026-12-18T02:00:00Z' }),
      ),
    },
  ]

  const outcome = await publish.publishPending({
    pending: pendingWith({
      changes: [scoreChange()],
      highlights: pendingHighlights({ searchState: { lastSearchAt: '2026-12-18T01:00:00Z' } }),
    }),
    operations: [manualOperation('sl-02', 'video000002')],
  })

  assert.equal(outcome.committed, true)
  assert.equal(state.headCalls, 2)
  assert.deepEqual(
    state.refReads.map((read) => read.ref),
    ['head-1', 'head-1', 'head-2', 'head-2'],
    'each attempt reads both files from that attempt\'s resolved head',
  )
  assert.equal(state.trees.length, 2)
  assert.equal(state.trees[1].baseTree, 'tree-head-2')
  assert.equal(state.blobs.length, 4)
  assert.deepEqual(state.commits[1].parents, ['head-2'])
  assert.match(state.blobs[2].content, /concurrent note/)
  assert.match(state.blobs[2].content, /"score":\{"persib":2,"opponent":1\}/)
  assert.match(state.blobs[3].content, /"sl-03"/)
  assert.match(state.blobs[3].content, /2026-12-18T02:00:00Z/, 'the newer search state is kept')
  assert.doesNotMatch(state.blobs[3].content, /2026-12-18T01:00:00Z/, 'the older token cannot rewind it')
  assert.deepEqual(state.refs, ['new-commit-1', 'new-commit-2'])
})

test('a second ref conflict surfaces as github_conflict (409)', async () => {
  state.heads = ['head-1', 'head-2']
  state.snapshots = [
    {
      fixtures: datasetModule.serializeDataset(baseDataset()),
      highlights: validate.serializeHighlightStore(baseStore()),
    },
    {
      fixtures: datasetModule.serializeDataset(baseDataset()),
      highlights: validate.serializeHighlightStore(baseStore()),
    },
  ]
  state.refFailures = 2

  await assert.rejects(
    publish.publishPending({ pending: pendingWith({ changes: [scoreChange()] }), operations: [] }),
    (error: unknown) => {
      assert.ok(error instanceof github.ShaConflictError)
      assert.equal(error.code, 'github_conflict')
      assert.equal(error.status, 409)
      return true
    },
  )
  assert.equal(state.refs.length, 2, 'each attempt tried the ref update once')
  assert.equal(state.commits.length, 2)
})

test('a stale fixture preview aborts before any Git object is created', async () => {
  await assert.rejects(
    publish.publishPending({
      pending: pendingWith({ changes: [scoreChange()] }),
      operations: [],
      recheck: async () => [
        { ...scoreChange(), set: { score: { persib: 9, opponent: 9 }, status: 'finished' } },
      ] as never,
    }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.equal(error.name, 'StalePreviewError')
      return true
    },
  )
  assert.equal(state.blobs.length, 0)
  assert.equal(state.trees.length, 0)
  assert.equal(state.commits.length, 0)
  assert.equal(state.refs.length, 0)
})

test('a recheck that still proposes the signed values proceeds', async () => {
  const outcome = await publish.publishPending({
    pending: pendingWith({ changes: [scoreChange()] }),
    operations: [],
    recheck: async () => [
      {
        ...scoreChange(),
        source: { name: 'Official source', url: 'https://example.test' },
      } as never,
    ],
  })

  assert.equal(outcome.committed, true)
  assert.equal(state.blobs.length, 1)
})

test('an invalid highlights file is never overwritten', async () => {
  state.snapshots[0].highlights = '{ this is not json'

  const outcome = await publish.publishPending({
    pending: pendingWith({
      changes: [],
      highlights: pendingHighlights({ searchState: { lastSearchAt: '2026-12-18T01:00:00Z' } }),
    }),
    operations: [],
  })

  assert.equal(outcome.committed, false)
  assert.equal(state.blobs.length, 0)
  assert.ok(outcome.warnings.some((warning) => /invalid/i.test(warning)))
  assert.ok(outcome.warnings.includes('Highlights were not written because the existing file is invalid'))
})

test('an invalid highlights file does not block a fixture commit and is never overwritten', async () => {
  state.snapshots[0].highlights = '{ this is not json'

  const outcome = await publish.publishPending({
    pending: pendingWith({
      changes: [scoreChange()],
      highlights: pendingHighlights({ searchState: { lastSearchAt: '2026-12-18T01:00:00Z' } }),
    }),
    operations: [],
  })

  assert.equal(outcome.committed, true)
  assert.equal(state.blobs.length, 1, 'no highlight blob is created')
  assert.deepEqual(
    state.trees[0].entries.map((entry) => entry.path),
    [FIXTURES_PATH],
    'only the fixtures file is part of the new tree',
  )
  assert.equal(state.commits.length, 1, 'one atomic commit')
  assert.deepEqual(state.refs, ['new-commit-1'], 'one ref update')
  assert.equal(outcome.files[0].action, 'changed')
  assert.equal(outcome.files[1].action, 'unchanged')
  assert.ok(outcome.warnings.some((warning) => /invalid/i.test(warning)))
  assert.ok(outcome.warnings.includes('Highlights were not written because the existing file is invalid'))
})

test('a missing highlights file keeps the safe fallback and can be created', async () => {
  state.snapshots[0].highlights = null

  const outcome = await publish.publishPending({
    pending: pendingWith({ changes: [], highlights: pendingHighlights() }),
    operations: [manualOperation()],
  })

  assert.equal(outcome.committed, true)
  assert.equal(state.blobs.length, 1)
  assert.deepEqual(state.trees[0].entries.map((entry) => entry.path), [HIGHLIGHTS_PATH])
  assert.ok(outcome.warnings.some((warning) => /does not exist on GitHub yet/.test(warning)))
})

test('published and manual highlight locks are respected by the atomic publisher', async () => {
  state.snapshots[0].highlights = validate.serializeHighlightStore(
    baseStore({ 'sl-01': storedHighlight() }),
  )

  const outcome = await publish.publishPending({
    pending: pendingWith({ changes: [], highlights: pendingHighlights() }),
    operations: [
      {
        fixtureId: 'sl-01',
        action: 'publish-auto',
        source: 'youtube',
        videoId: 'video000001',
        url: 'https://www.youtube.com/watch?v=video000001',
        title: 'Candidate',
        channel: 'YouTube',
      },
    ],
  })

  assert.equal(outcome.committed, false)
  assert.equal(state.blobs.length, 0)
  assert.ok(outcome.warnings.some((warning) => /already exists/.test(warning)))
})

test('replaying a rejection during its active cooldown creates no commit', async () => {
  state.snapshots[0].highlights = validate.serializeHighlightStore(
    baseStore({
      'sl-01': storedHighlight({
        status: 'rejected',
        videoId: undefined,
        url: undefined,
        nextSearchAfter: '2099-01-01T00:00:00Z',
        reason: 'All candidates rejected for this fixture',
      }),
    }),
  )

  const outcome = await publish.publishPending({
    pending: pendingWith({ changes: [], highlights: pendingHighlights() }),
    operations: [{ fixtureId: 'sl-01', action: 'reject', source: 'youtube' }],
  })

  assert.equal(outcome.committed, false)
  assert.equal(state.blobs.length, 0)
  assert.ok(outcome.warnings.some((warning) => /cooldown is already active/.test(warning)))
})

test('repeated confirmation of the same publish creates no duplicate commit', async () => {
  const pending = pendingWith({
    changes: [scoreChange()],
    highlights: pendingHighlights({ searchState: { lastSearchAt: '2026-12-18T01:00:00Z' } }),
  })
  const operations = [manualOperation()]

  const first = await publish.publishPending({ pending, operations })
  assert.equal(first.committed, true)
  const committedFixtures = state.blobs[0].content
  const committedHighlights = state.blobs[1].content

  state.heads = ['head-2']
  state.snapshots = [{ fixtures: committedFixtures, highlights: committedHighlights }]
  state.headCalls = 0
  state.blobs = []
  state.trees = []
  state.commits = []
  state.refs = []

  const second = await publish.publishPending({ pending, operations })
  assert.equal(second.committed, false)
  assert.equal(state.blobs.length, 0)
  assert.equal(state.trees.length, 0)
  assert.equal(state.commits.length, 0)
  assert.equal(state.refs.length, 0)
})
