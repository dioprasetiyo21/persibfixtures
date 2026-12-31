import { mergeHighlightOperations, withDefaultHighlightComment } from '@/lib/highlights/store'
import type { HighlightOperation, HighlightStore } from '@/lib/highlights/types'
import {
  emptyHighlightStore,
  mergeSearchStates,
  serializeHighlightStore,
  validateHighlightStore,
} from '@/lib/highlights/validate'
import { githubConfig, highlightsConfig, type GithubConfig } from './config'
import { DatasetError, serializeDataset, validateDataset } from './dataset'
import {
  GithubError,
  ShaConflictError,
  commitMessageFor,
  createBlob,
  createCommit,
  createTree,
  readCommitTree,
  readFileAtRef,
  resolveBranchHead,
  updateBranchRef,
  type GitTreeEntry,
} from './github'
import { elapsedMs, logStructured } from './observability'
import { mergePending, pendingIsStillValid } from './plan'
import type {
  Dataset,
  PendingPayload,
  ProposedChange,
  SyncConfirmResult,
  SyncKind,
} from './types'

export class StalePreviewError extends Error {
  constructor(readonly stale: Array<{ fixtureId: string; field: string }>) {
    super('Source information changed after this preview was generated. Run the refresh again.')
    this.name = 'StalePreviewError'
  }
}

export interface PublishInput {
  pending: PendingPayload
  operations: HighlightOperation[]
  /**
   * Set only when RECHECK_ON_CONFIRM is enabled. Scrapes official sources
   * against a snapshot and returns the fresh plan changes.
   */
  recheck?: (dataset: Dataset) => Promise<ProposedChange[]>
}

export interface PublishOutcome {
  committed: boolean
  /** The single commit created by the atomic publish, if any. */
  commit: { sha: string; url: string; message: string } | null
  files: NonNullable<SyncConfirmResult['files']>
  applied: number
  highlightsApplied?: number
  warnings: string[]
  fileSha: string | null
}

function nowWibIso(): string {
  const now = new Date()
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000)
  return `${wib.toISOString().slice(0, 19)}+07:00`
}

function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** Single-file messages stay byte-identical to the previous publisher. */
function publishMessage(
  kind: SyncKind,
  fixtureChanged: boolean,
  highlightChanged: boolean,
  fixtureCount: number,
  highlightCount: number,
): string {
  if (fixtureChanged && highlightChanged) {
    const subject = kind === 'schedule' ? 'fixtures schedule' : 'match scores'
    return `Update Persib ${subject} and highlights (${countLabel(fixtureCount, 'fixture', 'fixtures')}, ${countLabel(highlightCount, 'highlight', 'highlights')})`
  }
  if (highlightChanged) return commitMessageFor('highlights', highlightCount)
  return commitMessageFor(kind, fixtureCount)
}

interface DatasetSnapshot {
  dataset: Dataset
  content: string
  sha: string
}

/** Read the fixtures file from one immutable commit snapshot, strictly. */
async function readDatasetSnapshot(cfg: GithubConfig, ref: string): Promise<DatasetSnapshot> {
  const file = await readFileAtRef(cfg, cfg.path, ref)
  if (!file) {
    throw new GithubError(`Repository or file not found: ${cfg.owner}/${cfg.repo}/${cfg.path}`, 'config', 404)
  }
  let dataset: Dataset
  try {
    dataset = validateDataset(JSON.parse(file.content))
  } catch (error) {
    if (error instanceof DatasetError) throw error
    throw new DatasetError(`${cfg.path} on GitHub is not valid JSON`)
  }
  return { dataset, content: file.content, sha: file.sha }
}

interface HighlightSnapshot {
  store: HighlightStore
  sha: string | null
  content: string | null
  invalid: boolean
  warning?: string
}

/**
 * Read highlights from the same commit snapshot. Missing and invalid files
 * keep their existing fallback behaviour; invalid files are never overwritten.
 */
async function readHighlightSnapshot(cfg: GithubConfig, ref: string): Promise<HighlightSnapshot> {
  const file = await readFileAtRef(cfg, cfg.path, ref)
  if (!file) {
    return {
      store: emptyHighlightStore(),
      sha: null,
      content: null,
      invalid: false,
      warning: `${cfg.path} does not exist on GitHub yet; using an empty copy`,
    }
  }
  try {
    return {
      store: withDefaultHighlightComment(validateHighlightStore(JSON.parse(file.content))),
      sha: file.sha,
      content: file.content,
      invalid: false,
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'invalid JSON'
    return {
      store: emptyHighlightStore(),
      sha: null,
      content: file.content,
      invalid: true,
      warning: `${cfg.path} is invalid (${reason}); using an empty copy`,
    }
  }
}

/**
 * Publish fixtures and approved highlights as one commit. Both files are read
 * from the same resolved head commit; the branch ref is updated once with
 * `force: false`, so a failure (or a concurrent update) before that point can
 * never publish either file on its own.
 */
export async function publishPending(input: PublishInput): Promise<PublishOutcome> {
  const cfg = githubConfig()
  const highlightsCfg = highlightsConfig()
  const { pending, operations } = input
  const highlightRequested = operations.length > 0 || !!pending.highlights?.searchState

  let freshChanges: ProposedChange[] | null = null
  let lastError: unknown = null
  let attempt = 0
  const publishStarted = Date.now()
  const stage = (
    name: string,
    extra: { status?: string | number; code?: string; commitSha?: string } = {},
  ) => {
    logStructured({
      operation: 'publish',
      stage: name,
      durationMs: elapsedMs(publishStarted),
      attempt,
      ...extra,
    })
  }

  try {
    for (attempt = 0; attempt < 2; attempt++) {
      stage('attempt_start')
      const head = await resolveBranchHead(cfg)
      // All three reads depend only on the resolved head commit and are safe
      // to run concurrently against that same immutable snapshot.
      const readsStarted = Date.now()
      const [baseTree, fixtureSnapshot, highlightSnapshot] = await Promise.all([
        readCommitTree(cfg, head),
        readDatasetSnapshot(cfg, head),
        readHighlightSnapshot(highlightsCfg, head),
      ])
      logStructured({
        operation: 'publish',
        stage: 'snapshot_read',
        status: 'ok',
        durationMs: elapsedMs(readsStarted),
        attempt,
      })

      if (input.recheck) {
        // Scrape once; a retry only revalidates the same fresh plan against the
        // new snapshot instead of hitting the official sources twice.
        if (attempt === 0) freshChanges = await input.recheck(fixtureSnapshot.dataset)
        const validity = pendingIsStillValid(fixtureSnapshot.dataset, pending, freshChanges ?? [])
        if (!validity.valid) throw new StalePreviewError(validity.stale)
      }

      const warnings: string[] = []

      const fixtureMerge = mergePending(fixtureSnapshot.dataset, pending)
      let fixtureContent: string | null = null
      if (fixtureMerge.applied > 0) {
        const next = fixtureMerge.dataset
        next.meta.lastUpdated = nowWibIso()
        validateDataset(next)
        const serialized = serializeDataset(next)
        if (serialized !== fixtureSnapshot.content) fixtureContent = serialized
      }

      let highlightContent: string | null = null
      let highlightApplied = 0
      const highlightSkipped: Array<{ fixtureId: string; reason: string }> = []
      if (highlightRequested) {
        if (highlightSnapshot.warning) warnings.push(highlightSnapshot.warning)
        if (highlightSnapshot.invalid) {
          warnings.push('Highlights were not written because the existing file is invalid')
        } else {
          const merge = mergeHighlightOperations(highlightSnapshot.store, operations)
          const nextStore: HighlightStore = {
            ...merge.store,
            searchState: mergeSearchStates(
              highlightSnapshot.store.searchState,
              pending.highlights?.searchState,
            ),
          }
          // Validate the final store before any Git object is created.
          validateHighlightStore(nextStore)
          const serialized = serializeHighlightStore(nextStore)
          const normalizedCurrent = serializeHighlightStore(highlightSnapshot.store)
          if (serialized !== normalizedCurrent && serialized !== highlightSnapshot.content) {
            highlightContent = serialized
          }
          highlightApplied = merge.applied
          highlightSkipped.push(...merge.skipped)
        }
      }
      for (const skip of highlightSkipped) {
        warnings.push(`Highlight ${skip.fixtureId}: ${skip.reason}`)
      }
      stage('merge_validate', { status: 'ok' })

      if (!fixtureContent && !highlightContent) {
        stage('result', { status: 'unchanged' })
        return {
          committed: false,
          commit: null,
          files: [
            { path: cfg.path, committed: false, sha: fixtureSnapshot.sha, action: 'unchanged' },
            { path: highlightsCfg.path, committed: false, sha: highlightSnapshot.sha, action: 'unchanged' },
          ],
          applied: 0,
          ...(operations.length > 0 ? { highlightsApplied: 0 } : {}),
          warnings,
          fileSha: fixtureSnapshot.sha,
        }
      }

      // Only changed files become blobs; both blobs are independent and can be
      // created concurrently. Everything else is inherited from the base tree.
      const blobsStarted = Date.now()
      const [fixtureBlob, highlightBlob] = await Promise.all([
        fixtureContent ? createBlob(cfg, fixtureContent) : Promise.resolve(null),
        highlightContent ? createBlob(highlightsCfg, highlightContent) : Promise.resolve(null),
      ])
      logStructured({
        operation: 'publish',
        stage: 'blobs_created',
        status: 'ok',
        durationMs: elapsedMs(blobsStarted),
        attempt,
      })
      const entries: GitTreeEntry[] = []
      if (fixtureBlob) entries.push({ path: cfg.path, sha: fixtureBlob })
      if (highlightBlob) entries.push({ path: highlightsCfg.path, sha: highlightBlob })
      const tree = await createTree(cfg, baseTree, entries)
      const message = publishMessage(
        pending.kind,
        !!fixtureContent,
        !!highlightContent,
        fixtureMerge.applied,
        highlightApplied,
      )
      const commit = await createCommit(cfg, { message, tree, parents: [head] })
      stage('objects_created', { status: 'ok', commitSha: commit.sha })

      try {
        await updateBranchRef(cfg, commit.sha)
      } catch (error) {
        // A concurrent update is the only failure worth retrying: the next
        // attempt starts again from the new head, tree and file snapshots.
        if (error instanceof ShaConflictError && attempt === 0) {
          lastError = error
          stage('conflict_retry', { status: 'conflict', code: 'github_conflict' })
          continue
        }
        throw error
      }
      stage('ref_update', { status: 'ok' })
      stage('result', { status: 'committed', commitSha: commit.sha })

      return {
        committed: true,
        commit,
        files: [
          {
            path: cfg.path,
            committed: !!fixtureContent,
            sha: fixtureBlob ?? fixtureSnapshot.sha,
            action: fixtureContent ? 'changed' : 'unchanged',
          },
          {
            path: highlightsCfg.path,
            committed: !!highlightContent,
            sha: highlightBlob ?? highlightSnapshot.sha,
            action: highlightContent ? 'changed' : 'unchanged',
          },
        ],
        applied: fixtureContent ? fixtureMerge.applied : 0,
        ...(operations.length > 0 ? { highlightsApplied: highlightApplied } : {}),
        warnings,
        fileSha: fixtureBlob ?? fixtureSnapshot.sha,
      }
    }

    if (lastError instanceof GithubError) throw lastError
    throw new ShaConflictError()
  } catch (error) {
    stage('error', {
      status: 'error',
      code: error instanceof GithubError ? error.code : error instanceof DatasetError ? 'invalid_dataset' : 'internal',
    })
    throw error
  }
}
