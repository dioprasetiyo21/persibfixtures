import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import type { PublishOutcome } from '../lib/sync/publish'

const run = require('../lib/sync/run') as typeof import('../lib/sync/run')
const publishModule = require('../lib/sync/publish') as typeof import('../lib/sync/publish')
const pendingModule = require('../lib/sync/pending') as typeof import('../lib/sync/pending')
const storeModule = require('../lib/highlights/store') as typeof import('../lib/highlights/store')
const config = require('../lib/sync/config') as typeof import('../lib/sync/config')
const github = require('../lib/sync/github') as typeof import('../lib/sync/github')
const routeHandler = require('../lib/sync/route-handler') as typeof import('../lib/sync/route-handler')
const session = require('../lib/admin/session') as typeof import('../lib/admin/session')
const useSync = require('../hooks/use-sync') as typeof import('../hooks/use-sync')

const FIXTURES_PATH = config.githubConfig().path
const HIGHLIGHTS_PATH = config.highlightsConfig().path

function signToken(withHighlights = false): string {
  return pendingModule.signPending({
    v: 1,
    kind: 'scores',
    iat: Date.now(),
    exp: Date.now() + 60_000,
    baseSha: 'preview-file-sha',
    changes: [],
    ...(withHighlights
      ? {
          highlights: {
            baseSource: 'local' as const,
            baseSha: null,
            candidates: [],
            manualTargets: [],
            operations: [],
          },
        }
      : {}),
  }).token
}

function outcome(overrides: Partial<PublishOutcome> = {}): PublishOutcome {
  return {
    committed: true,
    commit: {
      sha: 'commit-sha-1',
      url: 'https://github.test/commit/commit-sha-1',
      message: 'Update Persib match scores (1 fixture)',
    },
    files: [
      { path: FIXTURES_PATH, committed: true, sha: 'fixture-blob', action: 'changed' },
      { path: HIGHLIGHTS_PATH, committed: true, sha: 'highlight-blob', action: 'changed' },
    ],
    applied: 1,
    highlightsApplied: 1,
    warnings: ['publisher warning'],
    fileSha: 'fixture-blob',
    ...overrides,
  }
}

function unchangedFiles() {
  return [
    { path: FIXTURES_PATH, committed: false, sha: 'fixture-file-sha', action: 'unchanged' as const },
    { path: HIGHLIGHTS_PATH, committed: false, sha: 'highlight-file-sha', action: 'unchanged' as const },
  ]
}

function authorizedConfirmRequest(body: unknown, ip: string): Request {
  const { token } = session.createAdminSession()
  return new Request('http://localhost/api/refresh/confirm', {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'x-forwarded-for': ip,
      cookie: `${session.ADMIN_COOKIE}=${encodeURIComponent(token)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  storeModule.operationsFromSelection = (async () => ({
    operations: [{ fixtureId: 'fx-1', action: 'reject', source: 'youtube' }],
    warnings: [],
  })) as never
  publishModule.publishPending = (async () => outcome()) as never
})

test('confirmPending maps a successful two-file commit to SyncConfirmResult', async () => {
  const published = outcome()
  publishModule.publishPending = (async () => published) as never
  storeModule.operationsFromSelection = (async () => ({
    operations: [{ fixtureId: 'fx-1', action: 'reject', source: 'youtube' }],
    warnings: ['selection warning'],
  })) as never

  const result = await run.confirmPending(signToken(true))

  assert.equal(result.ok, true)
  assert.equal(result.committed, true)
  assert.deepEqual(result.commit, published.commit)
  assert.deepEqual(result.files, published.files)
  assert.equal(result.applied, 1)
  assert.equal(result.highlightsApplied, 1)
  assert.equal(result.fileSha, 'fixture-blob')
  assert.equal(result.branch, config.githubConfig().branch)
  assert.equal(result.path, config.githubConfig().path)
  assert.equal(result.message, 'Changes successfully committed to GitHub.')
  assert.deepEqual(result.warnings, ['selection warning', 'publisher warning'])
  assert.equal(useSync.statusMessageForResult(result), useSync.SYNC_MESSAGES.committed)
})

test('confirmPending maps a fixtures-only commit', async () => {
  publishModule.publishPending = (async () =>
    outcome({
      files: [
        { path: FIXTURES_PATH, committed: true, sha: 'fixture-blob', action: 'changed' },
        { path: HIGHLIGHTS_PATH, committed: false, sha: 'highlight-file-sha', action: 'unchanged' },
      ],
      highlightsApplied: undefined,
    })) as never

  const result = await run.confirmPending(signToken())

  assert.equal(result.committed, true)
  assert.equal(result.applied, 1)
  assert.equal('highlightsApplied' in result, false)
  assert.equal(result.message, 'Changes successfully committed to GitHub.')
  assert.equal(result.files?.[0].action, 'changed')
  assert.equal(result.files?.[1].action, 'unchanged')
  assert.equal(useSync.statusMessageForResult(result), useSync.SYNC_MESSAGES.committed)
})

test('confirmPending maps a highlights-only commit', async () => {
  publishModule.publishPending = (async () =>
    outcome({
      files: [
        { path: FIXTURES_PATH, committed: false, sha: 'fixture-file-sha', action: 'unchanged' },
        { path: HIGHLIGHTS_PATH, committed: true, sha: 'highlight-blob', action: 'changed' },
      ],
      applied: 0,
      highlightsApplied: 1,
    })) as never

  const result = await run.confirmPending(signToken(true))

  assert.equal(result.committed, true)
  assert.equal(result.applied, 0)
  assert.equal(result.highlightsApplied, 1)
  assert.equal(result.message, 'Highlight changes successfully committed to GitHub.')
  assert.equal(result.files?.[0].action, 'unchanged')
  assert.equal(result.files?.[1].action, 'changed')
  assert.equal(useSync.statusMessageForResult(result), useSync.SYNC_MESSAGES.committed)
})

test('confirmPending maps a no-op confirmation', async () => {
  publishModule.publishPending = (async () =>
    outcome({
      committed: false,
      commit: null,
      files: unchangedFiles(),
      applied: 0,
      highlightsApplied: undefined,
      warnings: [],
      fileSha: 'fixture-file-sha',
    })) as never

  const result = await run.confirmPending(signToken())

  assert.equal(result.committed, false)
  assert.equal(result.commit, null)
  assert.equal(result.applied, 0)
  assert.equal(result.message, 'All fixtures are already up to date. No commit required.')
  assert.equal(useSync.statusMessageForResult(result), useSync.SYNC_MESSAGES.upToDate)
})

test('a stale preview maps to HTTP 409 stale_preview through the confirm route', async () => {
  publishModule.publishPending = (async () => {
    throw new publishModule.StalePreviewError([{ fixtureId: 'fx-1', field: 'score' }])
  }) as never

  const response = await routeHandler.handleConfirm(
    authorizedConfirmRequest({ token: signToken() }, '198.51.100.201'),
  )

  assert.equal(response.status, 409)
  const body = (await response.json()) as { code?: string }
  assert.equal(body.code, 'stale_preview')
})

test('a GitHub conflict maps to HTTP 409 github_conflict through the confirm route', async () => {
  publishModule.publishPending = (async () => {
    throw new github.ShaConflictError()
  }) as never

  const response = await routeHandler.handleConfirm(
    authorizedConfirmRequest({ token: signToken() }, '198.51.100.202'),
  )

  assert.equal(response.status, 409)
  const body = (await response.json()) as { code?: string }
  assert.equal(body.code, 'github_conflict')
})
