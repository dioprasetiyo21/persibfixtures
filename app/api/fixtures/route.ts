import bundled from '@/data/fixtures.json'
import localResults from '@/data/results.json'
import { publicHighlights, readHighlightStore } from '@/lib/highlights/store'
import type { PublicHighlight } from '@/lib/highlights/types'
import { validateDataset } from '@/lib/sync/dataset'
import { readDataset } from '@/lib/sync/github'
import type { Dataset } from '@/lib/sync/types'
import { elapsedMs, logStructured } from '@/lib/sync/observability'
import { matchToFixtures, pendingFixtures } from '@/lib/score-sources'
import { cachedFetchSourceMatches } from '@/lib/score-sources-cache'
import type {
  Fixture,
  FixturesPayload,
  ScoreResult,
  ScoresInfo,
} from '@/lib/types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type ResultMap = Record<string, ScoreResult>

function isScore(value: unknown): value is ScoreResult {
  if (!value || typeof value !== 'object') return false
  const { persib, opponent } = value as Record<string, unknown>
  return (
    typeof persib === 'number' &&
    typeof opponent === 'number' &&
    Number.isInteger(persib) &&
    Number.isInteger(opponent) &&
    persib >= 0 &&
    opponent >= 0
  )
}

/**
 * Accepts either `{ results: { "<fixture id>": { persib, opponent } } }`
 * or `[{ id, persib, opponent }]`. Invalid entries are ignored.
 */
function parseResults(raw: unknown): ResultMap {
  const out: ResultMap = {}
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!isScore(item)) continue
      const id = (item as unknown as { id?: unknown }).id
      if (typeof id === 'string') out[id] = { persib: item.persib, opponent: item.opponent }
    }
    return out
  }
  const map = (raw as { results?: Record<string, unknown> } | null)?.results
  if (map && typeof map === 'object') {
    for (const [id, value] of Object.entries(map)) {
      if (isScore(value)) out[id] = { persib: value.persib, opponent: value.opponent }
    }
  }
  return out
}

async function loadRemoteResults(url: string): Promise<ResultMap> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Scores source responded ${res.status}`)
  return parseResults(await res.json())
}

/**
 * Fixtures are read at runtime from GitHub (data/fixtures.json on the
 * production branch) so a commit from the sync flow is visible after
 * revalidation. The bundled copy is only a fallback so the site keeps working
 * if GitHub is briefly unreachable.
 */
async function loadBase(fresh: boolean): Promise<{
  dataset: Dataset
  source: NonNullable<FixturesPayload['datasetSource']>
  error?: string
}> {
  const fixturesUrl = process.env.FIXTURES_SOURCE_URL
  if (fixturesUrl) {
    try {
      const res = await fetch(
        fixturesUrl,
        fresh ? { cache: 'no-store' } : { next: { revalidate: 3600, tags: ['fixtures'] } },
      )
      if (!res.ok) throw new Error(`Remote source responded ${res.status}`)
      return { dataset: validateDataset(await res.json()), source: 'remote' }
    } catch (error) {
      return {
        dataset: validateDataset(bundled),
        source: 'bundled',
        error: error instanceof Error ? error.message : 'Remote fixture source failed',
      }
    }
  }

  try {
    const result = await readDataset({ fresh })
    return { dataset: result.dataset, source: result.source }
  } catch (error) {
    return {
      dataset: validateDataset(bundled),
      source: 'bundled',
      error: error instanceof Error ? error.message : 'GitHub fixture source failed',
    }
  }
}

function normalize(data: Dataset, results: ResultMap): { fixtures: Fixture[]; applied: number } {
  let applied = 0
  const fixtures: Fixture[] = data.fixtures.map(({ sourceKey, sourceMatchId, ...f }) => {
    const fixture: Fixture = {
      ...f,
      ...(sourceMatchId ? { sourceMatchId } : {}),
      source: data.sources[sourceKey] ?? { name: sourceKey, url: '' },
    }
    const result = results[f.id]
    const open = f.status !== 'cancelled' && f.status !== 'postponed'
    if (result && open && (!f.score || f.score.persib !== result.persib || f.score.opponent !== result.opponent)) {
      if (!f.score) applied++
      fixture.score = result
      fixture.status = 'finished'
    }
    return fixture
  })
  return { fixtures, applied }
}

/**
 * Fixtures come from GitHub data/fixtures.json (or FIXTURES_SOURCE_URL, same shape).
 * Final scores are layered on top from data/results.json and, when set,
 * SCORES_SOURCE_URL. Pass ?refresh=1 to bypass cached sources.
 */
export async function GET(request: Request) {
  const started = Date.now()
  const forceFresh = new URL(request.url).searchParams.has('refresh')
  const scoresUrl = process.env.SCORES_SOURCE_URL
  const logStage = (
    stage: string,
    durationMs: number | undefined,
    extra: { status?: string | number; source?: string; code?: string } = {},
  ) => {
    logStructured({
      operation: 'fixtures.api',
      stage,
      ...(durationMs !== undefined ? { durationMs } : {}),
      status: extra.status ?? 'ok',
      ...(extra.source ? { source: extra.source } : {}),
      ...(extra.code ? { code: extra.code } : {}),
    })
  }

  try {
    const baseStarted = Date.now()
    const base = await loadBase(forceFresh)
    logStage('base_dataset', elapsedMs(baseStarted), {
      status: base.error ? 'fallback' : 'ok',
      source: base.source,
    })
    const errors: string[] = []
    if (base.error) errors.push(`${base.source} fixture source unavailable (${base.error})`)

    const scoresStarted = Date.now()
    const { matches, reports } = await cachedFetchSourceMatches(pendingFixtures(base.dataset.fixtures), {
      fresh: forceFresh,
    })
    const scraped = matchToFixtures(base.dataset.fixtures, matches)
    for (const report of reports) {
      // Only sanitized labels and boolean outcomes are logged; no error text
      // or scraped fixture/player content can reach the log stream.
      logStage('scores_source', undefined, {
        status: report.ok ? 'ok' : 'failed',
        source: report.name.replace(/[^A-Za-z0-9_.\- ]/g, '').slice(0, 80),
      })
      if (!report.ok) errors.push(`${report.name}: ${report.error ?? 'failed'}`)
    }
    logStage('scores_process', elapsedMs(scoresStarted), {
      status: reports.some((report) => !report.ok) ? 'partial' : 'ok',
      source: `${reports.filter((report) => report.ok).length}/${reports.length}`,
    })

    const manual = parseResults(localResults)
    let results: ResultMap = { ...scraped, ...manual }
    let origin: ScoresInfo['origin'] =
      Object.keys(scraped).length > 0
        ? 'remote'
        : Object.keys(manual).length > 0
          ? 'local'
          : 'dataset'

    if (scoresUrl) {
      try {
        results = { ...results, ...(await loadRemoteResults(scoresUrl)) }
        origin = 'remote'
      } catch (error) {
        errors.push(error instanceof Error ? error.message : 'Could not reach the scores source')
      }
    }

    // Highlights are optional and isolated: a missing or invalid highlight
    // store must never affect fixtures, scores, statistics, or the calendar.
    let highlights: Record<string, PublicHighlight> | undefined
    const highlightsStarted = Date.now()
    try {
      const current = await readHighlightStore({ fresh: forceFresh })
      const published = publicHighlights(current.store)
      if (Object.keys(published).length > 0) highlights = published
      logStage('highlights', elapsedMs(highlightsStarted), {
        status: 'ok',
        source: current.source,
      })
    } catch {
      logStage('highlights', elapsedMs(highlightsStarted), { status: 'failed' })
      // Degrade to no highlights.
    }

    const scoresError = errors.length > 0 ? errors.join(' · ') : undefined
    const { fixtures, applied } = normalize(base.dataset, results)
    const payload: FixturesPayload = {
      meta: base.dataset.meta,
      fixtures,
      refreshedAt: new Date().toISOString(),
      datasetSource: base.source,
      ...(base.error ? { datasetError: base.error } : {}),
      scores: { origin, applied, ...(scoresError ? { error: scoresError } : {}) },
      ...(highlights ? { highlights } : {}),
    }
    logStage('total', elapsedMs(started), { status: 'ok' })
    return Response.json(payload, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    logStage('total', elapsedMs(started), { status: 'error', code: 'internal' })
    return Response.json(
      { error: error instanceof Error ? error.message : 'Failed to load fixtures' },
      { status: 502 },
    )
  }
}
