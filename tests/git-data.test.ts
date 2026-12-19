import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import type { GithubConfig } from '../lib/sync/config'

const github = require('../lib/sync/github') as typeof import('../lib/sync/github')

const cfg: GithubConfig = {
  owner: 'octo',
  repo: 'persib',
  branch: 'feat/unified-scores-highlights',
  path: 'data/fixtures.json',
  apiBase: 'https://api.github.test',
  token: 'test-token',
}

const originalFetch = globalThis.fetch
let calls: Array<{ url: string; init: RequestInit }> = []

type MockResponse = { status: number; body?: unknown; headers?: Record<string, string> }

function mockFetch(handler: (url: string, init: RequestInit) => MockResponse): void {
  calls = []
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, init })
    const result = handler(url, init)
    return new Response(result.body === undefined ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { 'content-type': 'application/json', ...(result.headers ?? {}) },
    })
  }) as typeof fetch
}

function sentHeaders(call: { init: RequestInit }): Record<string, string> {
  return (call.init.headers ?? {}) as Record<string, string>
}

function sentBody(call: { init: RequestInit }): Record<string, unknown> {
  return JSON.parse(String(call.init.body)) as Record<string, unknown>
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('resolveBranchHead resolves the configured branch and sends authenticated headers', async () => {
  mockFetch(() => ({ status: 200, body: { ref: 'refs/heads/x', object: { sha: 'head-sha' } } }))

  assert.equal(await github.resolveBranchHead(cfg), 'head-sha')
  assert.equal(calls.length, 1)
  assert.equal(
    calls[0].url,
    'https://api.github.test/repos/octo/persib/git/ref/heads/feat/unified-scores-highlights',
  )
  assert.equal(calls[0].init.method, 'GET')
  const headers = sentHeaders(calls[0])
  assert.equal(headers.Authorization, 'Bearer test-token')
  assert.equal(headers.Accept, 'application/vnd.github+json')
  assert.equal(headers['X-GitHub-Api-Version'], '2022-11-28')
  assert.match(String(headers['User-Agent']), /PersibFixturesSync/)
})

test('branch names are encoded per segment, keeping the slash GitHub expects', async () => {
  mockFetch(() => ({ status: 200, body: { object: { sha: 'head-sha' } } }))

  await github.resolveBranchHead({ ...cfg, branch: 'feature/score sync' })

  assert.equal(
    calls[0].url,
    'https://api.github.test/repos/octo/persib/git/ref/heads/feature/score%20sync',
  )
})

test('readCommitTree extracts the base tree SHA from the head commit', async () => {
  mockFetch(() => ({ status: 200, body: { sha: 'head-sha', tree: { sha: 'base-tree' } } }))

  assert.equal(await github.readCommitTree(cfg, 'head-sha'), 'base-tree')
  assert.equal(calls[0].url, 'https://api.github.test/repos/octo/persib/git/commits/head-sha')
})

test('readFileAtRef reads the configured path from the pinned commit snapshot', async () => {
  mockFetch(() => ({
    status: 200,
    body: { sha: 'blob-sha', content: Buffer.from('{"a":1}').toString('base64') },
  }))

  const file = await github.readFileAtRef(cfg, 'data/highlights.json', 'head-sha')

  assert.deepEqual(file, { sha: 'blob-sha', content: '{"a":1}' })
  assert.equal(
    calls[0].url,
    'https://api.github.test/repos/octo/persib/contents/data/highlights.json?ref=head-sha',
  )
})

test('readFileAtRef returns null for a missing file so callers can choose the fallback', async () => {
  mockFetch(() => ({ status: 404, body: { message: 'Not Found' } }))

  assert.equal(await github.readFileAtRef(cfg, 'data/highlights.json', 'head-sha'), null)
})

test('createBlob sends utf-8 content and returns the blob SHA', async () => {
  mockFetch(() => ({ status: 201, body: { sha: 'blob-new' } }))

  assert.equal(await github.createBlob(cfg, 'hello'), 'blob-new')
  assert.equal(calls[0].url, 'https://api.github.test/repos/octo/persib/git/blobs')
  assert.equal(calls[0].init.method, 'POST')
  assert.deepEqual(sentBody(calls[0]), { content: 'hello', encoding: 'utf-8' })
})

test('createTree uses base_tree and only the supplied entries', async () => {
  mockFetch(() => ({ status: 201, body: { sha: 'tree-new' } }))

  const tree = await github.createTree(cfg, 'base-tree', [
    { path: '/data/fixtures.json', sha: 'blob-1' },
    { path: 'data/highlights.json', sha: 'blob-2' },
  ])

  assert.equal(tree, 'tree-new')
  assert.deepEqual(sentBody(calls[0]), {
    base_tree: 'base-tree',
    tree: [
      { path: 'data/fixtures.json', mode: '100644', type: 'blob', sha: 'blob-1' },
      { path: 'data/highlights.json', mode: '100644', type: 'blob', sha: 'blob-2' },
    ],
  })
})

test('createCommit creates one commit with the resolved head as its only parent', async () => {
  mockFetch(() => ({
    status: 201,
    body: { sha: 'commit-new', html_url: 'https://github.test/commit/new', message: 'msg' },
  }))

  const commit = await github.createCommit(cfg, {
    message: 'msg',
    tree: 'tree-new',
    parents: ['head-sha'],
  })

  assert.deepEqual(commit, {
    sha: 'commit-new',
    url: 'https://github.test/commit/new',
    message: 'msg',
  })
  assert.deepEqual(sentBody(calls[0]), {
    message: 'msg',
    tree: 'tree-new',
    parents: ['head-sha'],
  })
})

test('updateBranchRef patches the branch once with force false', async () => {
  mockFetch(() => ({ status: 200, body: { object: { sha: 'commit-new' } } }))

  await github.updateBranchRef(cfg, 'commit-new')

  assert.equal(
    calls[0].url,
    'https://api.github.test/repos/octo/persib/git/refs/heads/feat/unified-scores-highlights',
  )
  assert.equal(calls[0].init.method, 'PATCH')
  assert.deepEqual(sentBody(calls[0]), { sha: 'commit-new', force: false })
})

test('a non-fast-forward ref update maps to ShaConflictError (github_conflict, 409)', async () => {
  mockFetch(() => ({ status: 422, body: { message: 'Update is not a fast forward' } }))

  await assert.rejects(github.updateBranchRef(cfg, 'commit-new'), (error: unknown) => {
    assert.ok(error instanceof github.ShaConflictError)
    assert.equal(error.code, 'github_conflict')
    assert.equal(error.status, 409)
    return true
  })
})

test('an unrelated 422 mentioning sha is not treated as a ref conflict', async () => {
  mockFetch(() => ({ status: 422, body: { message: 'Object does not exist [sha]' } }))

  await assert.rejects(github.updateBranchRef(cfg, 'commit-new'), (error: unknown) => {
    assert.ok(error instanceof github.GithubError)
    assert.equal(error instanceof github.ShaConflictError, false)
    assert.equal(error.code, 'github_error')
    assert.equal(error.status, 422)
    return true
  })
})

test('a 422 for a missing reference is a configuration error, not a conflict', async () => {
  mockFetch(() => ({ status: 422, body: { message: 'Reference does not exist' } }))

  await assert.rejects(github.updateBranchRef(cfg, 'commit-new'), (error: unknown) => {
    assert.ok(error instanceof github.GithubError)
    assert.equal(error instanceof github.ShaConflictError, false)
    assert.equal(error.code, 'config')
    assert.equal(error.status, 404)
    return true
  })
})

test('authentication failures map to config errors', async () => {
  mockFetch(() => ({ status: 401, body: { message: 'Bad credentials' } }))

  await assert.rejects(github.resolveBranchHead(cfg), (error: unknown) => {
    assert.ok(error instanceof github.GithubError)
    assert.equal(error.code, 'config')
    assert.equal(error.status, 401)
    return true
  })
})

test('a missing branch is a configuration error', async () => {
  mockFetch(() => ({ status: 404, body: { message: 'Not Found' } }))

  await assert.rejects(github.resolveBranchHead(cfg), (error: unknown) => {
    assert.ok(error instanceof github.GithubError)
    assert.equal(error.code, 'config')
    assert.equal(error.status, 404)
    return true
  })
})

test('GitHub rate limits map to github_error 429', async () => {
  mockFetch(() => ({
    status: 403,
    headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1700000000' },
    body: { message: 'API rate limit exceeded' },
  }))

  await assert.rejects(github.resolveBranchHead(cfg), (error: unknown) => {
    assert.ok(error instanceof github.GithubError)
    assert.equal(error.code, 'github_error')
    assert.equal(error.status, 429)
    return true
  })
})

test('write failures without permission map to config 403', async () => {
  mockFetch(() => ({ status: 403, body: { message: 'Resource not accessible by integration' } }))

  await assert.rejects(github.createBlob(cfg, 'hello'), (error: unknown) => {
    assert.ok(error instanceof github.GithubError)
    assert.equal(error.code, 'config')
    assert.equal(error.status, 403)
    return true
  })
})
