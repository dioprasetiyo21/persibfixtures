import assert from 'node:assert/strict'
import { test } from 'node:test'

const github = require('../lib/sync/github') as typeof import('../lib/sync/github')
const publish = require('../lib/sync/publish') as typeof import('../lib/sync/publish')
const obs = require('../lib/sync/observability') as typeof import('../lib/sync/observability')
const datasetModule = require('../lib/sync/dataset') as typeof import('../lib/sync/dataset')
const config = require('../lib/sync/config') as typeof import('../lib/sync/config')
const validate = require('../lib/highlights/validate') as typeof import('../lib/highlights/validate')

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
    fixtures: [],
  })
  return {
    fixtures: datasetModule.serializeDataset(dataset),
    highlights: validate.serializeHighlightStore(validate.emptyHighlightStore()),
  }
}

function captureLogs(fn: () => Promise<unknown> | unknown): Promise<{
  output: string
  records: Array<Record<string, unknown>>
}> {
  const chunks: string[] = []
  const original = process.stdout.write
  ;(process.stdout as unknown as { write: unknown }).write = (chunk: unknown) => {
    chunks.push(String(chunk))
    return true
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      process.stdout.write = original
    })
    .then(() => {
      const output = chunks.join('')
      const records = output
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>)
      return { output, records }
    })
}

function mockFetch(handler: (url: string, init: RequestInit) => { status: number; body: unknown }) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, init })
    const res = handler(url, init)
    return new Response(JSON.stringify(res.body), {
      status: res.status,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  return calls
}

const originalFetch = globalThis.fetch
const cfg = {
  owner: 'octo',
  repo: 'persib',
  branch: 'main',
  path: 'data/fixtures.json',
  apiBase: 'https://api.github.test',
  token: 'SENTINEL_GITHUB_TOKEN',
}

test('githubFetch emits safe request logs and preserves GithubError behaviour', async () => {
  let request = 0
  const calls = mockFetch((url) => {
    request++
    if (request === 1) return { status: 401, body: { message: 'Bad credentials' } }
    return { status: 200, body: { object: { sha: 'head-sha' } } }
  })
  try {
    const failed = await captureLogs(() =>
      assert.rejects(
        github.resolveBranchHead(cfg),
        (error: unknown) => {
          assert.ok(error instanceof github.GithubError)
          assert.equal(error.code, 'config')
          assert.equal(error.status, 401)
          return true
        },
      ),
    )
    assert.equal(failed.records.length, 1)
    assert.equal(failed.records[0].status, 401)
    assert.equal(failed.records[0].code, 'github_error')
    assert.equal(failed.output.includes('SENTINEL_GITHUB_TOKEN'), false)
    assert.equal(failed.output.includes('Bad credentials'), false)
    assert.equal(calls[0].init.method, 'GET')
    const { output, records } = await captureLogs(() => github.resolveBranchHead(cfg))
    assert.equal(calls.length, 2)
    assert.equal(records.length, 1)
    assert.equal(records[0].operation, 'github.request')
    assert.equal(records[0].stage, '/repos/octo/persib/git/ref/heads/main')
    assert.equal(records[0].source, 'GET')
    assert.equal(records[0].status, 200)
    assert.equal('code' in records[0], false)
    assert.equal(typeof records[0].durationMs, 'number')
    assert.equal(output.includes('SENTINEL_GITHUB_TOKEN'), false)
    assert.equal(output.includes('Authorization'), false)
    assert.equal(output.includes('Bad credentials'), false)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('publish logs stages and commitSha only after commit creation, without altering success', async () => {
  const original = {
    resolveBranchHead: github.resolveBranchHead,
    readCommitTree: github.readCommitTree,
    readFileAtRef: github.readFileAtRef,
    createBlob: github.createBlob,
    createTree: github.createTree,
    createCommit: github.createCommit,
    updateBranchRef: github.updateBranchRef,
  }
  try {
    const files = sampleFiles()
    github.resolveBranchHead = (async () => 'head-1') as never
    github.readCommitTree = (async () => 'tree-head-1') as never
    github.readFileAtRef = (async (_cfg: unknown, path: string) => {
      if (path === config.githubConfig().path) return { content: files.fixtures, sha: 'fixture-file-sha' }
      if (path === config.highlightsConfig().path) return { content: files.highlights, sha: 'highlight-file-sha' }
      return null
    }) as never
    github.createBlob = (async () => 'blob-1') as never
    github.createTree = (async () => 'new-tree-1') as never
    github.createCommit = (async () => ({
      sha: 'abcdef0123456789',
      url: 'https://github.test/commit/abcdef0123456789',
      message: 'msg',
    })) as never
    github.updateBranchRef = (async () => {}) as never

    const { output, records } = await captureLogs(() =>
      publish.publishPending({
        pending: {
          v: 1,
          kind: 'scores',
          exp: Date.now() + 60_000,
          iat: Date.now(),
          baseSha: 'preview-file-sha',
          changes: [],
          highlights: {
            baseSource: 'github',
            baseSha: 'preview-highlight-sha',
            candidates: [],
            manualTargets: [],
            operations: [],
            searchState: { lastSearchAt: '2026-12-18T01:00:00Z' },
          },
        },
        operations: [],
      }),
    )

    const stages = records.map((record) => record.stage)
    assert.deepEqual(stages, [
      'attempt_start',
      'snapshot_read',
      'merge_validate',
      'blobs_created',
      'objects_created',
      'ref_update',
      'result',
    ])
    assert.equal(records[4].commitSha, 'abcdef0123456789')
    assert.equal(records[6].commitSha, 'abcdef0123456789')
    assert.equal('commitSha' in records[0], false)
    assert.equal(output.includes('preview-file-sha'), false)
    assert.equal(output.includes('preview-highlight-sha'), false)
  } finally {
    Object.assign(github, original)
  }
})

test('publish retry and failure semantics remain unchanged with logging', async () => {
  const original = {
    resolveBranchHead: github.resolveBranchHead,
    readCommitTree: github.readCommitTree,
    readFileAtRef: github.readFileAtRef,
    createBlob: github.createBlob,
    createTree: github.createTree,
    createCommit: github.createCommit,
    updateBranchRef: github.updateBranchRef,
  }
  try {
    const files = sampleFiles()
    github.resolveBranchHead = (async () => 'head-1') as never
    github.readCommitTree = (async () => 'tree-head-1') as never
    github.readFileAtRef = (async (_cfg: unknown, path: string) => {
      if (path === config.githubConfig().path) return { content: files.fixtures, sha: 'fixture-file-sha' }
      if (path === config.highlightsConfig().path) return { content: files.highlights, sha: 'highlight-file-sha' }
      return null
    }) as never
    github.createBlob = (async () => 'blob-1') as never
    github.createTree = (async () => 'tree-1') as never
    github.createCommit = (async () => ({
      sha: 'abcdef0123456789',
      url: 'https://github.test/commit/abcdef0123456789',
      message: 'msg',
    })) as never
    let refs = 0
    github.updateBranchRef = (async () => {
      refs++
      throw new github.ShaConflictError()
    }) as never

    const { records } = await captureLogs(async () => {
      await assert.rejects(
        publish.publishPending({
          pending: {
            v: 1,
            kind: 'scores',
            exp: Date.now() + 60_000,
            iat: Date.now(),
            baseSha: null,
            changes: [],
            highlights: {
              baseSource: 'github',
              baseSha: null,
              candidates: [],
              manualTargets: [],
              operations: [],
              searchState: { lastSearchAt: '2026-12-18T01:00:00Z' },
            },
          },
          operations: [],
        }),
        (error: unknown) => {
          assert.ok(error instanceof github.ShaConflictError)
          assert.equal(error.code, 'github_conflict')
          return true
        },
      )
    })

    assert.equal(refs, 2, 'one retry on conflict')
    assert.equal(records.filter((r) => r.stage === 'attempt_start').length, 2)
    assert.equal(records.filter((r) => r.stage === 'conflict_retry').length, 1)
    const last = records[records.length - 1]
    assert.equal(last.stage, 'error')
    assert.equal(last.status, 'error')
    assert.equal(last.code, 'github_conflict')
    assert.equal(obs.elapsedMs(Date.now()), 0)
  } finally {
    Object.assign(github, original)
  }
})
