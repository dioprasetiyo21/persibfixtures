/**
 * Safe, structured JSON logging for performance baselines.
 *
 * Only the allowlisted scalar fields below are ever serialized. Callers must
 * pass sanitized values (never headers, bodies, tokens, cookies, secrets, or
 * dataset contents). Logging is best-effort: any failure is swallowed so
 * observability can never interrupt application or publishing behaviour.
 */

export interface StructuredLogFields {
  operation: string
  stage?: string
  durationMs?: number
  status?: string | number
  attempt?: number
  code?: string
  source?: string
  commitSha?: string
}

const ALLOWED_FIELDS = [
  'operation',
  'stage',
  'durationMs',
  'status',
  'attempt',
  'code',
  'source',
  'commitSha',
] as const

type AllowedField = (typeof ALLOWED_FIELDS)[number]

const MAX_TEXT_LENGTH = 200
const HEX_SHA = /^[a-f0-9]{7,64}$/i
const SENSITIVE_WORD =
  /(?:bearer|token|secret|password|passwd|cookie|authorization|api[_-]?key|session|ghp_|github_pat_)/i

function safeText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  // Plain identifiers/labels only: no key=value pairs, query strings, quotes,
  // or credential-shaped words.
  if (SENSITIVE_WORD.test(trimmed)) return undefined
  if (!/^[A-Za-z0-9_./\- ]+$/.test(trimmed)) return undefined
  return trimmed.slice(0, MAX_TEXT_LENGTH)
}

function safeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.round(value * 100) / 100)
    : undefined
}

function safeStatus(value: unknown): string | number | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1000) {
    return value
  }
  return safeText(value)
}

function safeAttempt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100) {
    return value
  }
  return undefined
}

function safeCommitSha(value: unknown): string | undefined {
  if (typeof value === 'string' && HEX_SHA.test(value.trim())) return value.trim()
  return undefined
}

function sanitize(fields: StructuredLogFields): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const key of ALLOWED_FIELDS) {
    const value = fields[key as AllowedField]
    let clean: string | number | undefined
    switch (key) {
      case 'operation':
      case 'stage':
      case 'code':
      case 'source':
        clean = safeText(value)
        break
      case 'durationMs':
        clean = safeNumber(value)
        break
      case 'status':
        clean = safeStatus(value)
        break
      case 'attempt':
        clean = safeAttempt(value)
        break
      case 'commitSha':
        clean = safeCommitSha(value)
        break
    }
    if (clean !== undefined) out[key] = clean
  }
  return out
}

/** Emit one allowlisted JSON record. Never throws. */
export function logStructured(fields: StructuredLogFields): void {
  try {
    const record = sanitize(fields)
    if (!record.operation) return
    process.stdout.write(`${JSON.stringify(record)}\n`)
  } catch {
    // Logging must never affect the primary operation.
  }
}

/** Sanitize an API path for logging: strip query strings and keep safe chars. */
export function sanitizeLogPath(raw: string): string | undefined {
  const withoutQuery = raw.split('?')[0]
  const withoutBase = withoutQuery.replace(/^https?:\/\/[^/]+/, '')
  return safeText(withoutBase)
}

export function elapsedMs(start: number): number {
  const duration = Date.now() - start
  return Math.max(0, Math.round(duration * 100) / 100)
}
