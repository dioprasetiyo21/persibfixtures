import assert from 'node:assert/strict'
import { test } from 'node:test'

const obs = require('../lib/sync/observability') as typeof import('../lib/sync/observability')

interface LogCapture {
  lines: string[]
  restore: () => void
}

function captureStdout(fn: () => void): LogCapture {
  const lines: string[] = []
  const original = process.stdout.write
  ;(process.stdout as unknown as { write: unknown }).write = (chunk: unknown) => {
    lines.push(String(chunk))
    return true
  }
  try {
    fn()
  } finally {
    process.stdout.write = original
  }
  return {
    lines,
    restore: () => {},
  }
}

function records(capture: LogCapture): Array<Record<string, unknown>> {
  return capture.lines
    .join('')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>)
}

test('structured logs contain required allowlisted fields and omit absent optional fields', () => {
  const capture = captureStdout(() => {
    obs.logStructured({ operation: 'publish', stage: 'attempt_start', durationMs: 12.345, status: 'ok' })
  })
  try {
    const [record] = records(capture)
    assert.equal(record.operation, 'publish')
    assert.equal(record.stage, 'attempt_start')
    assert.equal(record.durationMs, 12.35)
    assert.equal(record.status, 'ok')
    for (const optional of ['attempt', 'code', 'source', 'commitSha']) {
      assert.equal(optional in record, false, `${optional} must be omitted when absent`)
    }
    assert.deepEqual(Object.keys(record).sort(), ['durationMs', 'operation', 'stage', 'status'])
  } finally {
    capture.restore()
  }
})

test('sentinel secrets never appear in structured output', () => {
  const capture = captureStdout(() => {
    obs.logStructured({
      operation: 'publish',
      stage: 'authorization: Bearer ghp_SENTINEL_TOKEN',
      status: 'Authorization: Bearer ghp_SENTINEL_TOKEN',
      code: 'SYNC_ADMIN_PASSWORD=SENTINEL_PASSWORD cookie=SENTINEL_COOKIE',
      source: 'preview-token:SENTINEL_TOKEN\nGITHUB_TOKEN=SENTINEL',
      commitSha: 'SENTINEL_SECRET_NOT_A_SHA',
    })
    obs.logStructured({
      operation: 'github.request',
      stage: obs.sanitizeLogPath('https://api.github.com/repos/o/r/contents/data/fixtures.json?ref=head&token=SENTINEL_QUERY'),
      source: 'POST',
      status: 500,
      code: 'github_error',
    })
  })
  try {
    const output = capture.lines.join('')
    for (const sentinel of ['SENTINEL', 'ghp_', 'Bearer', 'GITHUB_TOKEN', 'cookie=', '\nGITHUB']) {
      assert.equal(output.includes(sentinel), false, `${sentinel} leaked into logs`)
    }
    const [record, request] = records(capture)
    assert.equal('commitSha' in record, false)
    assert.equal(request.stage, '/repos/o/r/contents/data/fixtures.json')
  } finally {
    capture.restore()
  }
})

test('logging failures never interrupt the primary operation', () => {
  const original = process.stdout.write
  ;(process.stdout as unknown as { write: unknown }).write = () => {
    throw new Error('stdout broken')
  }
  try {
    assert.doesNotThrow(() =>
      obs.logStructured({ operation: 'publish', stage: 'attempt_start', status: 'ok' }),
    )
  } finally {
    process.stdout.write = original
  }
})

test('elapsedMs is non-negative and bounded to two decimals', () => {
  assert.equal(obs.elapsedMs(Date.now() + 1000), 0)
  assert.equal(obs.elapsedMs(Date.now() - 1234), 1234)
})
