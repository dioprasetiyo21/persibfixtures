import { revalidatePath, revalidateTag } from 'next/cache'
import { effectiveFinishedFixtures } from '@/lib/highlights/eligibility'
import { findHighlightCandidates } from '@/lib/highlights/search'
import { operationsFromSelection, readHighlightStore } from '@/lib/highlights/store'
import type {
  HighlightPreview,
  HighlightSelection,
  PendingHighlights,
} from '@/lib/highlights/types'
import type { CompetitionId, RawFixture } from '@/lib/types'
import type { SourceMatch as ScoreSourceMatch } from '@/lib/score-sources'
import { RECHECK_ON_CONFIRM, githubConfig } from './config'
import { DatasetError } from './dataset'
import { readDataset } from './github'
import { buildPlan, projectFixtures, toProposed, wibDate } from './plan'
import { pendingExpiry, readPending, signPending } from './pending'
import { publishPending } from './publish'
import { FIXTURES_TAG } from '../score-sources-cache'
import { collectSourceMatches } from './sources'
import { isPersib } from './teams'
import type {
  Dataset,
  PendingPayload,
  PreviewSummary,
  ProposedChange,
  SkippedMatch,
  SourceMatch,
  SourceReport,
  SyncConfirmResult,
  SyncKind,
  SyncPreview,
} from './types'

export { StalePreviewError } from './publish'

export class SourceUnavailableError extends Error {
  constructor(readonly reports: SourceReport[]) {
    super('Every official source failed. Existing fixture data was not modified.')
    this.name = 'SourceUnavailableError'
  }
}

function summarize(
  checked: number,
  unchanged: number,
  skipped: SkippedMatch[],
  changes: ProposedChange[],
): PreviewSummary {
  return {
    checked,
    changed: changes.filter((change) => change.kind === 'update').length,
    created: changes.filter((change) => change.kind === 'create').length,
    unchanged,
    skipped: skipped.length,
  }
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error'
}

function revalidateFixtureData(): void {
  try {
    revalidateTag(FIXTURES_TAG, { expire: 0 })
    revalidatePath('/api/fixtures')
  } catch {
    // Revalidation outside a request scope is harmless.
  }
}

/**
 * Minimal score rows for `matchToFixtures`, derived from the rows a scores
 * refresh already collected. Avoids scraping the same sources twice while
 * keeping effectiveFinishedFixtures authoritative for eligibility.
 */
function scoreMatchesForDiscovery(matches: SourceMatch[]): ScoreSourceMatch[] {
  const rows: ScoreSourceMatch[] = []
  for (const match of matches) {
    if (!match.date || match.status !== 'finished') continue
    if (match.homeScore === null || match.awayScore === null) continue
    const persibHome = isPersib(match.homeTeam)
    rows.push({
      competition: match.competition,
      date: match.date,
      opponent: persibHome ? match.awayTeam : match.homeTeam,
      score: persibHome
        ? { persib: match.homeScore, opponent: match.awayScore }
        : { persib: match.awayScore, opponent: match.homeScore },
    })
  }
  return rows
}

async function previewHighlights(
  fixtures: RawFixture[],
  options: { matches?: ScoreSourceMatch[]; fixtureChanges?: boolean } = {},
): Promise<{
  preview?: HighlightPreview
  pending?: PendingHighlights
  warnings: string[]
}> {
  try {
    const finished = await effectiveFinishedFixtures(fixtures, { matches: options.matches })
    const current = await readHighlightStore()
    const result = await findHighlightCandidates(finished, current.store)
    const warnings = [...(current.warning ? [current.warning] : []), ...result.preview.warnings]
    const hasCandidates = result.preview.candidates.length > 0
    const hasManualTargets = result.preview.manualTargets.length > 0
    const searchStateChanged = result.preview.searchStateChanged
    // A preview is legitimately open for fixture changes, candidates, or search
    // state. Manual URL targets never open one by themselves, but whenever it is
    // open they are signed into it, regardless of which reason opened it.
    const previewIsOpen =
      hasCandidates || searchStateChanged || !!options.fixtureChanges
    const showPreview = hasCandidates || hasManualTargets || searchStateChanged
    return {
      preview: showPreview ? result.preview : undefined,
      pending: previewIsOpen
        ? {
            baseSource: current.source,
            baseSha: current.sha,
            candidates: result.preview.candidates,
            manualTargets: result.preview.manualTargets,
            operations: [],
            ...(searchStateChanged ? { searchState: result.searchState } : {}),
          }
        : undefined,
      warnings,
    }
  } catch (error) {
    return { warnings: [`Automatic highlight preview failed: ${safeError(error)}`] }
  }
}

/** Step A: read GitHub, scrape official sources, and return a preview only. */
export async function runPreview(kind: SyncKind): Promise<SyncPreview> {
  const latest = await readDataset()
  const { matches, reports } = await collectSourceMatches(kind, latest.dataset.fixtures)

  const attempted = reports.filter((report) => !report.note)
  if (attempted.length > 0 && attempted.every((report) => !report.ok)) {
    throw new SourceUnavailableError(reports)
  }

  const plan = buildPlan(kind, latest.dataset.fixtures, matches)
  const warnings: string[] = []

  const unavailable = reports.filter((report) => report.unavailableWeeks.length > 0)
  for (const report of unavailable) {
    warnings.push(`${report.name}: weeks ${report.unavailableWeeks.join(', ')} are not published yet`)
  }
  for (const report of reports) {
    if (!report.ok && report.error) warnings.push(`${report.name}: ${report.error}`)
  }
  if (plan.changes.length === 0) {
    warnings.push(
      kind === 'schedule'
        ? 'No schedule differences found between the official source and GitHub.'
        : 'No score differences found between the official source and GitHub.',
    )
  }

  // Highlight Discovery belongs to the scores refresh. Any failure is
  // contained here so valid score changes are still previewed. Discovery
  // receives the projected fixtures (pending score plan already applied) so
  // its queries and eligibility never use a stale scoreline.
  let highlights: HighlightPreview | undefined
  let pendingHighlights: PendingHighlights | undefined
  if (kind === 'scores') {
    const projected = projectFixtures(latest.dataset, plan.changes)
    const result = await previewHighlights(projected, {
      matches: scoreMatchesForDiscovery(matches),
      fixtureChanges: plan.changes.length > 0,
    })
    highlights = result.preview
    pendingHighlights = result.pending
    warnings.push(...result.warnings)
  }

  let token = ''
  let expiresAt = new Date().toISOString()
  if (plan.changes.length > 0 || pendingHighlights) {
    const payload: PendingPayload = {
      v: 1,
      kind,
      iat: Date.now(),
      exp: pendingExpiry(),
      baseSha: latest.sha,
      changes: plan.changes.map(toProposed),
      ...(pendingHighlights ? { highlights: pendingHighlights } : {}),
    }
    const signed = signPending(payload)
    token = signed.token
    expiresAt = signed.expiresAt
  }

  return {
    ok: true,
    kind,
    token,
    expiresAt,
    generatedAt: new Date().toISOString(),
    base: {
      source: latest.source,
      sha: latest.sha,
      fixtureCount: latest.dataset.fixtures.length,
      branch: githubConfig().branch,
      path: githubConfig().path,
    },
    summary: summarize(plan.checked, plan.unchanged, plan.skipped, plan.changes),
    changes: plan.changes,
    reports,
    skipped: plan.skipped,
    warnings,
    ...(highlights ? { highlights } : {}),
  }
}

function weeksForRecheck(pending: PendingPayload): Partial<Record<CompetitionId, number[]>> {
  const byCompetition: Partial<Record<CompetitionId, number[]>> = {}
  for (const change of pending.changes) {
    if (change.week === null) continue
    if (change.competition !== 'SL' && change.competition !== 'ILC') continue
    const set = new Set(byCompetition[change.competition] ?? [])
    for (const week of [change.week - 1, change.week, change.week + 1]) if (week >= 1) set.add(week)
    byCompetition[change.competition] = [...set].sort((a, b) => a - b)
  }
  return byCompetition
}

/** User-facing result copy. Non-fatal warnings never turn a full write into a partial one. */
export function confirmationMessage(args: {
  committed: boolean
  failedFiles: string[]
  fixtureCommitted: boolean
}): string {
  if (args.committed && args.failedFiles.length > 0) {
    return 'Some changes were committed, but not all files could be updated.'
  }
  if (!args.committed) return 'All fixtures are already up to date. No commit required.'
  return args.fixtureCommitted
    ? 'Changes successfully committed to GitHub.'
    : 'Highlight changes successfully committed to GitHub.'
}

/**
 * Step C: verify the signed preview, then publish fixtures and approved
 * highlights as one atomic GitHub commit (Git Data API). A failure before the
 * branch ref update publishes neither file.
 */
export async function confirmPending(
  token: string,
  selection?: HighlightSelection,
): Promise<SyncConfirmResult> {
  const parsed = readPending(token)
  if (!parsed.ok) {
    if (parsed.reason === 'expired') throw new ExpiredPreviewError()
    throw new InvalidPreviewError()
  }
  const pending = parsed.payload

  const selected = pending.highlights
    ? await operationsFromSelection(pending.highlights, selection)
    : null
  const operations = selected?.operations ?? []

  const published = await publishPending({
    pending,
    operations,
    ...(RECHECK_ON_CONFIRM
      ? {
          recheck: async (dataset: Dataset) => {
            const { matches } = await collectSourceMatches(pending.kind, dataset.fixtures, {
              fresh: true,
              weeksByCompetition: weeksForRecheck(pending),
            })
            return buildPlan(pending.kind, dataset.fixtures, matches).changes
          },
        }
      : {}),
  })

  if (published.committed) revalidateFixtureData()

  const cfg = githubConfig()
  const warnings = [...(selected?.warnings ?? []), ...published.warnings]

  return {
    ok: true,
    committed: published.committed,
    message: confirmationMessage({
      committed: published.committed,
      failedFiles: [],
      fixtureCommitted: published.files[0]?.committed ?? false,
    }),
    applied: published.applied,
    commit: published.commit,
    fileSha: published.fileSha,
    branch: cfg.branch,
    path: cfg.path,
    ...(operations.length > 0 ? { highlightsApplied: published.highlightsApplied ?? 0 } : {}),
    files: published.files,
    warnings,
  }
}

export class InvalidPreviewError extends Error {
  constructor() {
    super('Confirmation token is invalid. Run the refresh again.')
    this.name = 'InvalidPreviewError'
  }
}

export class ExpiredPreviewError extends Error {
  constructor() {
    super('Confirmation token expired. Run the refresh again.')
    this.name = 'ExpiredPreviewError'
  }
}

export { DatasetError, wibDate }
