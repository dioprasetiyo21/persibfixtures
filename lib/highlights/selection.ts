import type { HighlightCandidate, HighlightPreview, HighlightSelection } from './types'

export const EMPTY_SELECTION: HighlightSelection = {
  approvedCandidateIds: [],
  rejectedFixtureIds: [],
  manualUrls: {},
}

/**
 * Highlight work that can justify opening a preview by itself. Manual URL
 * targets are intentionally excluded: they are options, not pending work.
 */
export function hasHighlightWork(preview: HighlightPreview | undefined): boolean {
  return !!preview && (preview.candidates.length > 0 || preview.searchStateChanged)
}

/** Anything the highlight section can display or accept once a preview is open. */
export function hasHighlightOptions(preview: HighlightPreview | undefined): boolean {
  return (
    !!preview &&
    (preview.candidates.length > 0 ||
      preview.manualTargets.length > 0 ||
      preview.searchStateChanged)
  )
}

export interface CandidateGroup {
  fixtureId: string
  candidates: HighlightCandidate[]
}

/** Keeps the preview order stable while grouping cards by fixture. */
export function groupCandidatesByFixture(candidates: HighlightCandidate[]): CandidateGroup[] {
  const byFixture = new Map<string, HighlightCandidate[]>()
  for (const candidate of candidates) {
    const group = byFixture.get(candidate.fixtureId)
    if (group) group.push(candidate)
    else byFixture.set(candidate.fixtureId, [candidate])
  }
  return [...byFixture.entries()].map(([fixtureId, items]) => ({ fixtureId, candidates: items }))
}

export function approveCandidate(
  selection: HighlightSelection,
  candidate: HighlightCandidate,
): HighlightSelection {
  return {
    ...selection,
    approvedCandidateIds: [
      ...selection.approvedCandidateIds.filter(
        (id) => !id.startsWith(`${candidate.fixtureId}:`),
      ),
      candidate.id,
    ],
  }
}

/** Fixture-level rejection: no toggle, and no candidate id is stored. */
export function rejectFixture(
  selection: HighlightSelection,
  fixtureId: string,
): HighlightSelection {
  return {
    ...selection,
    approvedCandidateIds: selection.approvedCandidateIds.filter(
      (id) => !id.startsWith(`${fixtureId}:`),
    ),
    rejectedFixtureIds: [...new Set([...selection.rejectedFixtureIds, fixtureId])],
  }
}

/** Only clears the preview decision; stored cooldown is server-side and untouched. */
export function undoRejectFixture(
  selection: HighlightSelection,
  fixtureId: string,
): HighlightSelection {
  return {
    ...selection,
    rejectedFixtureIds: selection.rejectedFixtureIds.filter((id) => id !== fixtureId),
  }
}

export function setManualUrl(
  selection: HighlightSelection,
  fixtureId: string,
  url: string,
): HighlightSelection {
  const manualUrls = { ...selection.manualUrls }
  if (url.trim()) manualUrls[fixtureId] = url
  else delete manualUrls[fixtureId]
  return { ...selection, manualUrls }
}

export interface SelectionCounts {
  approved: number
  rejected: number
  manual: number
}

export function selectionCounts(selection: HighlightSelection): SelectionCounts {
  return {
    approved: selection.approvedCandidateIds.length,
    rejected: selection.rejectedFixtureIds.length,
    manual: Object.keys(selection.manualUrls).length,
  }
}

export type FixtureDecisionState = 'undecided' | 'approved' | 'rejected'

export interface FixtureDecision {
  state: FixtureDecisionState
  approvedCandidate?: HighlightCandidate
  cooldownUntil?: string
  /** True when the rejection comes from this preview, not from stored cooldown. */
  isPreviewReject: boolean
}

export function fixtureDecision(input: {
  fixtureId: string
  candidates: HighlightCandidate[]
  selection: HighlightSelection
  cooldownUntil?: string
}): FixtureDecision {
  const { fixtureId, candidates, selection, cooldownUntil } = input

  if (selection.rejectedFixtureIds.includes(fixtureId)) {
    return { state: 'rejected', cooldownUntil, isPreviewReject: true }
  }

  const approvedCandidate = candidates.find((candidate) =>
    selection.approvedCandidateIds.includes(candidate.id),
  )
  if (approvedCandidate) {
    return { state: 'approved', approvedCandidate, isPreviewReject: false }
  }

  if (cooldownUntil) {
    return { state: 'rejected', cooldownUntil, isPreviewReject: false }
  }

  return { state: 'undecided', isPreviewReject: false }
}

const WIB_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
]

/** Deterministic WIB wall-clock formatting; avoids ICU/locale differences during SSR. */
export function formatWib(iso: string): string {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return iso
  const date = new Date(time + 7 * 60 * 60 * 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getUTCDate())} ${WIB_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} WIB`
}
