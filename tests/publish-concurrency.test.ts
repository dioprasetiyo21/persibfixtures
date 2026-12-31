import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

const github = require('../lib/sync/github') as typeof import('../lib/sync/github')
const publish = require('../lib/sync/publish') as typeof import('../lib/sync/publish')
const config = require('../lib/sync/config') as typeof import('../lib/sync/config')
const datasetModule = require('../lib/sync/dataset') as typeof import('../lib/sync/dataset')
const validate = require('../lib/highlights/validate') as typeof import('../lib/highlights/validate')

function startedFlag(initial: { value: boolean }): () => boolean {
  return () => initial.value
}

function makeDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  const state = { value: false }
  return {
    promise,
    resolve,
    reject,
    started: startedFlag(state),
    mark: () => {
      state.value = true
    },
  }
}

function sampleFiles() {
  const dataset = datasetModule.validateDataset({
    meta: {
      club: 'Persib Bandung',
      season: '2026/27',
      seasonStart: '2026-08',
      seasonEnd: '2027-06',
      lastUpdated: '2026-12-01T00:00:00+07:00',
      timezone: 'Asia/Jakarta',
      notes: '',
    },
    sources: {},
    fixtures: [
      {
        id: 'sl-01',
        competition: 'SL',
        round: 'Putaran 1',
        date: '2026-12-01',
        kickoff: '19:00',
        kickoffConfirmed: true,
        opponent: 'PSM Makassar',
        venueType: 'home',
        stadium: 'GBLA',
        status: 'scheduled',
        sourceKey: 'ileague',
        verifiedAt: '2026-12-01',
      },
    ],
  })
  return {
    fixtures: datasetModule.serializeDataset(dataset),
    highlights: validate.serializeHighlightStore(validate.emptyHighlightStore()),
  }
}

function pending(overrides: Partial<Parameters<typeof publish.publishPending>[0]['pending']> = {}) {
  return {
    v: 1 as const,
    kind: 'scores' as const,
    exp: Date.now() + 60_000,
    iat: Date.now(),
    baseSha: 'preview-file-sha',
    changes: [],
    highlights: {
      baseSource: 'github' as const,
      baseSha: 'preview-highlight-sha',
      candidates: [],
      manualTargets: [],
      operations: [],
      searchState: { lastSearchAt: '2026-12-18T01:00:00Z' },
    },
    ...overrides,
  }
}

const original = {
  resolveBranchHead: github.resolveBranchHead,
  readCommitTree: github.readCommitTree,
  readFileAtRef: github.readFileAtRef,
  createBlob: github.createBlob,
  createTree: github.createTree,
  createCommit: github.createCommit,
  updateBranchRef: github.updateBranchRef,
}

let events: string[]
let treeEntries: Array<{ path: string; sha: string }>
let baseTrees: string[]
let parents: string[][]
let refUpdates: Array<{ cfg: unknown; sha: string }>

beforeEach(() => {
  events = []
  treeEntries = []
  baseTrees = []
  parents = []
  refUpdates = []
})

function restore() {
  Object.assign(github, original)
}

function stubReady(options: { head?: string; heads?: string[]; refError?: Error } = {}) {
  const validHeads = options.heads ?? [options.head ?? 'head-1']
  const files = sampleFiles()
  const fixturePath = config.githubConfig().path
  const highlightPath = config.highlightsConfig().path
  github.resolveBranchHead = (async () => {
    events.push('head')
    return options.head ?? 'head-1'
  }) as never
  github.readCommitTree = (async (_cfg: unknown, sha: string) => {
    events.push(`commit:${sha}`)
    return `tree-${sha}`
  }) as never
  github.readFileAtRef = (async (_cfg: unknown, path: string, ref: string) => {
    events.push(`read:${path}@${ref}`)
    if (!validHeads.includes(ref)) throw new Error(`unexpected ref ${ref}`)
    if (path === fixturePath) return { content: files.fixtures, sha: 'fixture-file-sha' }
    if (path === highlightPath) return { content: files.highlights, sha: 'highlight-file-sha' }
    return null
  }) as never
  github.createBlob = (async (_cfg: unknown, content: string) => {
    events.push(`blob:${content.includes('"fixtures"') ? 'fixtures' : 'highlights'}`)
    return content.includes('"fixtures"') ? 'blob-fixture' : 'blob-highlight'
  }) as never
  github.createTree = (async (_cfg: unknown, base: string, entries: Array<{ path: string; sha: string }>) => {
    events.push('tree')
    baseTrees.push(base)
    treeEntries.push(...entries)
    return 'new-tree'
  }) as never
  github.createCommit = (async (_cfg: unknown, args: { tree: string; parents: string[] }) => {
    events.push('commit')
    parents.push(args.parents)
    return { sha: 'new-commit', url: 'https://github.test/commit/new-commit', message: 'msg' }
  }) as never
  github.updateBranchRef = (async (cfg: unknown, sha: string) => {
    events.push('ref')
    refUpdates.push({ cfg, sha })
    if (options.refError) throw options.refError
  }) as never
}

test('snapshot reads start concurrently after head resolution with the same headSha', async () => {
  const files = sampleFiles()
  const fixturePath = config.githubConfig().path
  const highlightPath = config.highlightsConfig().path
  const head = makeDeferred<string>()
  const commit = makeDeferred<string>()
  const fixtures = makeDeferred<{ content: string; sha: string }>()
  const highlights = makeDeferred<{ content: string; sha: string }>()

  github.resolveBranchHead = (async () => {
    events.push('head')
    return head.promise
  }) as never
  github.readCommitTree = (async (_cfg: unknown, sha: string) => {
    events.push(`commit:${sha}`)
    commit.mark()
    return commit.promise
  }) as never
  github.readFileAtRef = (async (_cfg: unknown, path: string, ref: string) => {
    events.push(`read:${path}@${ref}`)
    if (path === fixturePath) {
      fixtures.mark()
      return fixtures.promise
    }
    if (path === highlightPath) {
      highlights.mark()
      return highlights.promise
    }
    return null
  }) as never
  github.createBlob = (async () => 'blob') as never
  github.createTree = (async () => 'new-tree') as never
  github.createCommit = (async () => ({
    sha: 'new-commit',
    url: 'https://github.test/commit/new-commit',
    message: 'msg',
  })) as never
  github.updateBranchRef = (async () => {}) as never

  try {
    const work = publish.publishPending({ pending: pending(), operations: [] })
    await Promise.resolve()
    assert.equal(head.started(), false, 'reads wait for head resolution')
    head.resolve('head-7')
    await new Promise((resolve) => setImmediate(resolve))

    assert.equal(commit.started(), true)
    assert.equal(fixtures.started(), true)
    assert.equal(highlights.started(), true)
    assert.deepEqual(events, [
      'head',
      'commit:head-7',
      `read:${fixturePath}@head-7`,
      `read:${highlightPath}@head-7`,
    ])

    // Resolve in reverse to prove no implicit ordering dependency.
    highlights.resolve({ content: files.highlights, sha: 'hl-sha' })
    fixtures.resolve({ content: files.fixtures, sha: 'fx-sha' })
    commit.resolve('tree-head-7')
    const outcome = await work
    assert.equal(outcome.committed, true)
  } finally {
    restore()
  }
})

test('blob creation runs concurrently for both changed files and maps SHAs to paths', async () => {
  stubReady()
  const fixtureBlob = makeDeferred<string>()
  const highlightBlob = makeDeferred<string>()
  let treeCalled = false
  let commitCalled = false
  let refCalled = false

  github.createBlob = (async (_cfg: unknown, content: string) => {
    events.push(`blob:${content.includes('"fixtures"') ? 'fixtures' : 'highlights'}`)
    if (content.includes('"fixtures"')) {
      fixtureBlob.mark()
      return fixtureBlob.promise
    }
    highlightBlob.mark()
    return highlightBlob.promise
  }) as never
  github.createTree = (async (_cfg: unknown, base: string, entries: Array<{ path: string; sha: string }>) => {
    assert.equal(fixtureBlob.started() && highlightBlob.started(), true)
    treeCalled = true
    events.push('tree')
    baseTrees.push(base)
    treeEntries.push(...entries)
    return 'new-tree'
  }) as never
  github.createCommit = (async (_cfg: unknown, args: { tree: string; parents: string[] }) => {
    assert.equal(treeCalled, true)
    commitCalled = true
    events.push('commit')
    parents.push(args.parents)
    return { sha: 'new-commit', url: 'https://github.test/commit/new-commit', message: 'msg' }
  }) as never
  github.updateBranchRef = (async () => {
    assert.equal(commitCalled, true)
    refCalled = true
    events.push('ref')
  }) as never

  try {
    const work = publish.publishPending({
      pending: pending({
        changes: [
          {
            fixtureId: 'sl-01',
            kind: 'update',
            set: { score: { persib: 2, opponent: 1 }, status: 'finished' },
            verifiedAt: '2026-12-18',
            source: { name: 'src', url: 'https://example.test' },
            sourceMatchId: null,
            week: 1,
            competition: 'SL',
            label: 'Persib vs PSM Makassar',
          },
        ],
      }),
      operations: [],
    })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(fixtureBlob.started(), true)
    assert.equal(highlightBlob.started(), true)
    assert.equal(treeCalled, false, 'tree waits for both blobs')
    assert.equal(commitCalled, false)
    assert.equal(refCalled, false)

    // Resolve highlight blob first to verify path association.
    highlightBlob.resolve('blob-highlight')
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(treeCalled, false, 'tree still waits for fixture blob')
    fixtureBlob.resolve('blob-fixture')

    const outcome = await work
    assert.equal(outcome.committed, true)
    assert.equal(refCalled, true)
    assert.deepEqual(baseTrees, ['tree-head-1'])
    assert.deepEqual(parents, [['head-1']])
    assert.deepEqual(treeEntries, [
      { path: config.githubConfig().path, sha: 'blob-fixture' },
      { path: config.highlightsConfig().path, sha: 'blob-highlight' },
    ])
  } finally {
    restore()
  }
})

const scoreChange = {
  fixtureId: 'sl-01',
  kind: 'update' as const,
  set: { score: { persib: 2, opponent: 1 }, status: 'finished' },
  verifiedAt: '2026-12-18',
  source: { name: 'src', url: 'https://example.test' },
  sourceMatchId: null,
  week: 1,
  competition: 'SL' as const,
  label: 'Persib vs PSM Makassar',
}

test('single-file changes create only that blob; no-op creates no publishing calls', async () => {
  try {
    // Fixtures-only.
    stubReady()
    const fixtureOnly = await publish.publishPending({
      pending: pending({ changes: [scoreChange], highlights: undefined }),
      operations: [],
    })
    assert.deepEqual(treeEntries, [{ path: config.githubConfig().path, sha: 'blob-fixture' }])
    assert.equal(fixtureOnly.committed, true)
    restore()

    // Highlights-only (search-state change).
    events = []
    treeEntries = []
    stubReady()
    const highlightOnly = await publish.publishPending({ pending: pending(), operations: [] })
    assert.deepEqual(treeEntries, [{ path: config.highlightsConfig().path, sha: 'blob-highlight' }])
    assert.equal(highlightOnly.committed, true)
    restore()

    // No-op: fixture values already present and no highlight work.
    events = []
    treeEntries = []
    stubReady()
    const noop = await publish.publishPending({
      pending: pending({ changes: [], highlights: undefined }),
      operations: [],
    })
    assert.equal(noop.committed, false)
    assert.deepEqual(events, ['head', 'commit:head-1', `read:${config.githubConfig().path}@head-1`, `read:${config.highlightsConfig().path}@head-1`])
  } finally {
    restore()
  }
})

test('a snapshot read failure propagates without starting dependent stages', async () => {
  const fixtures = makeDeferred<{ content: string; sha: string }>()
  stubReady()
  github.readFileAtRef = (async (_cfg: unknown, path: string) => {
    events.push(`read:${path}`)
    if (path === config.githubConfig().path) return fixtures.promise
    return { content: sampleFiles().highlights, sha: 'hl-sha' }
  }) as never
  try {
    const work = publish.publishPending({ pending: pending(), operations: [] })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(events.some((event) => event.startsWith('blob:')), false)
    fixtures.reject(new github.GithubError('GitHub 500', 'github_error', 502))
    await assert.rejects(work, /GitHub 500/)
    assert.equal(events.includes('tree'), false)
    assert.equal(events.includes('commit'), false)
    assert.equal(events.includes('ref'), false)
  } finally {
    restore()
  }
})

test('a conflict retry obtains a fresh head and reads all snapshots against the new head', async () => {
  const heads = ['head-1', 'head-2']
  let headIndex = 0
  stubReady({ heads })
  github.resolveBranchHead = (async () => {
    events.push('head')
    return heads[headIndex++]
  }) as never
  github.updateBranchRef = (async () => {
    events.push('ref')
    throw new github.ShaConflictError()
  }) as never
  try {
    await assert.rejects(
      publish.publishPending({ pending: pending(), operations: [] }),
      (error: unknown) => error instanceof github.ShaConflictError,
    )
    const reads = events.filter((event) => event.startsWith('read:'))
    assert.equal(reads.length, 4, 'two attempts × two snapshot reads')
    assert.ok(reads.includes(`read:${config.githubConfig().path}@head-1`))
    assert.ok(reads.includes(`read:${config.highlightsConfig().path}@head-1`))
    assert.ok(reads.includes(`read:${config.githubConfig().path}@head-2`))
    assert.ok(reads.includes(`read:${config.highlightsConfig().path}@head-2`))
    assert.ok(events.includes('commit:head-1'))
    assert.ok(events.includes('commit:head-2'))
    assert.equal(events.filter((event) => event === 'ref').length, 2, 'one ref update per attempt')
    assert.equal(parents.length, 2)
    assert.deepEqual(parents[1], ['head-2'])
  } finally {
    restore()
  }
})
