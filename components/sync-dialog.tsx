'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Check, ExternalLink, Link2, Loader2, Video } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { COMPETITION_MAP } from '@/lib/competitions'
import { syncMessages, type UseSync } from '@/hooks/use-sync'
import {
  EMPTY_SELECTION,
  approveCandidate as approveCandidateInSelection,
  fixtureDecision,
  formatWib,
  groupCandidatesByFixture,
  hasHighlightOptions,
  hasHighlightWork as hasPendingHighlightWork,
  rejectFixture as rejectFixtureInSelection,
  selectionCounts,
  setManualUrl as setManualUrlInSelection,
  undoRejectFixture,
  type FixtureDecision,
} from '@/lib/highlights/selection'
import type { HighlightCandidate, HighlightSelection } from '@/lib/highlights/types'
import { localizeKnownText, translate } from '@/lib/i18n'
import type { ProposedChange } from '@/lib/sync/types'
import { cn } from '@/lib/utils'

function value(text: string | null): string {
  return text === null || text === '' ? '—' : text
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

function ChangeCard({ change }: { change: ProposedChange }) {
  const { locale } = useLanguage()
  const comp = COMPETITION_MAP[change.competition]
  return (
    <article className="rounded-lg border border-border bg-card p-3">
      <header className="flex flex-wrap items-center gap-2">
        <span
          className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
          style={{ backgroundColor: comp.color, color: comp.text }}
        >
          {comp.short}
        </span>
        <h4 className="font-display text-sm font-bold uppercase leading-tight text-brand">
          {change.home} {translate(locale, 'common.vs')} {change.away}
        </h4>
        {change.kind === 'create' && (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
            {translate(locale, 'sync.summary.newFixture')}
          </span>
        )}
        <span className="ml-auto text-[11px] font-medium text-muted-foreground">
          #{change.fixtureId}
          {change.week !== null
            ? ` · ${translate(locale, 'sync.summary.week', { value: change.week })}`
            : ''}
        </span>
      </header>

      <p className="mt-0.5 text-[11px] text-muted-foreground">
        {localizeKnownText(locale, change.round)}
      </p>

      <dl className="mt-2 divide-y divide-border/70">
        {change.changes.map((field) => (
          <div key={field.field} className="grid grid-cols-[104px_1fr] gap-2 py-1.5 text-xs">
            <dt className="font-semibold uppercase tracking-wider text-muted-foreground">
              {localizeKnownText(locale, field.label)}
            </dt>
            <dd className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground line-through decoration-red-400/70">
                {value(field.from)}
              </span>
              <span aria-hidden className="text-muted-foreground">
                →
              </span>
              <span className="font-semibold text-foreground">{value(field.to)}</span>
            </dd>
          </div>
        ))}
      </dl>

      {change.warnings.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {change.warnings.map((warning) => (
            <li key={warning} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span>{localizeKnownText(locale, warning)}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
        <span>{translate(locale, 'sync.summary.source')}:</span>
        <a
          href={change.source.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-info underline-offset-2 hover:underline"
        >
          {change.source.name}
          <ExternalLink className="size-3" aria-hidden />
        </a>
        <span>
          ·{' '}
          {translate(locale, 'sync.summary.verified', {
            value: localizeKnownText(locale, change.verifiedAt),
          })}
        </span>
      </p>
    </article>
  )
}

function CandidateCard({
  candidate,
  approved,
  manualOverride,
  approveDisabled,
  onApprove,
}: {
  candidate: HighlightCandidate
  approved: boolean
  manualOverride: boolean
  approveDisabled: boolean
  onApprove: () => void
}) {
  const { locale } = useLanguage()
  return (
    <article
      className={cn(
        'rounded-lg border bg-card p-3',
        approved ? 'border-emerald-400 dark:border-emerald-500/60' : 'border-border',
      )}
    >
      <div className="flex flex-wrap items-start gap-2">
        <Video className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
        <div className="min-w-0 flex-1">
          <a
            href={candidate.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-start gap-1 text-sm font-semibold leading-snug text-foreground underline-offset-2 hover:underline"
          >
            <span className="line-clamp-2">{candidate.title}</span>
            <ExternalLink className="mt-0.5 size-3 shrink-0" aria-hidden />
          </a>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {candidate.channel} · {formatDuration(candidate.durationSeconds)} ·{' '}
            {translate(locale, 'highlights.score')} {candidate.score}
          </p>
        </div>
      </div>

      {candidate.reasons.length > 0 && (
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          {candidate.reasons.map((reason) => localizeKnownText(locale, reason)).join(' · ')}
        </p>
      )}

      {manualOverride && (
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
          <Link2 className="size-3 shrink-0" aria-hidden />
          {translate(locale, 'sync.decisions.manualOverride')}
        </p>
      )}

      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          type="button"
          variant={approved ? 'default' : 'outline'}
          size="sm"
          onClick={onApprove}
          disabled={approveDisabled}
          aria-pressed={approved}
        >
          <Check aria-hidden />
          {translate(locale, approved ? 'sync.decisions.approved' : 'sync.decisions.approve')}
        </Button>
      </div>
    </article>
  )
}

function FixtureGroup({
  fixtureId,
  label,
  candidates,
  decision,
  manualOverride,
  onApprove,
  onRejectAll,
  onUndoReject,
}: {
  fixtureId: string
  label: string
  candidates: HighlightCandidate[]
  decision: FixtureDecision
  manualOverride: boolean
  onApprove: (candidate: HighlightCandidate) => void
  onRejectAll: () => void
  onUndoReject: () => void
}) {
  const { locale } = useLanguage()
  const status =
    decision.state === 'rejected'
      ? decision.cooldownUntil
        ? translate(locale, 'sync.decisions.rejectedUntil', {
            date: formatWib(decision.cooldownUntil),
          })
        : translate(locale, 'sync.decisions.rejected')
      : decision.state === 'approved'
        ? translate(locale, 'sync.decisions.selected', {
            title: decision.approvedCandidate?.title ?? '',
          })
        : translate(locale, 'sync.decisions.undecided')

  return (
    <section
      className={cn(
        'flex flex-col gap-2 rounded-lg border p-3',
        decision.state === 'rejected' &&
          'border-amber-300 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-500/5',
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-bold uppercase tracking-wider text-brand">
            {label}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">#{fixtureId} · {status}</p>
          {decision.state === 'rejected' && !decision.cooldownUntil && (
            <p className="mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
              {translate(locale, 'sync.decisions.cooldownNote')}
            </p>
          )}
          {decision.state === 'rejected' && decision.cooldownUntil && !decision.isPreviewReject && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {translate(locale, 'sync.decisions.storedCooldownNote')}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {decision.state === 'rejected' && decision.isPreviewReject ? (
            <Button type="button" variant="outline" size="sm" onClick={onUndoReject}>
              {translate(locale, 'sync.decisions.undoReject')}
            </Button>
          ) : decision.state !== 'rejected' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRejectAll}
              disabled={manualOverride}
            >
              {translate(locale, 'sync.decisions.rejectAll')}
            </Button>
          ) : null}
        </div>
      </header>
      <div className="flex flex-col gap-2">
        {candidates.map((candidate) => (
          <CandidateCard
            key={candidate.id}
            candidate={candidate}
            approved={decision.state === 'approved' && decision.approvedCandidate?.id === candidate.id}
            manualOverride={manualOverride}
            approveDisabled={manualOverride || decision.state === 'rejected'}
            onApprove={() => onApprove(candidate)}
          />
        ))}
      </div>
    </section>
  )
}

export function SyncDialog({ sync }: { sync: UseSync }) {
  const { locale } = useLanguage()
  const [adminPassword, setAdminPassword] = useState('')
  const [selection, setSelection] = useState<HighlightSelection>(EMPTY_SELECTION)

  const preview = sync.preview
  const highlights = preview?.highlights
  // Work alone can open the preview; options (including manual targets) render in it.
  const hasHighlightWork = hasPendingHighlightWork(highlights)
  const hasHighlightOptionsInPreview = hasHighlightOptions(highlights)
  const open = sync.phase === 'preview' || sync.phase === 'committing'
  const authOpen = sync.authOpen
  const committing = sync.phase === 'committing'
  const title = preview?.changes.length && hasHighlightOptionsInPreview
    ? translate(
        locale,
        sync.kind === 'scores'
          ? 'sync.titles.scoresHighlightPreview'
          : 'sync.titles.scheduleHighlightPreview',
      )
    : hasHighlightWork
      ? translate(locale, 'sync.titles.matchHighlightsFound')
      : sync.kind === 'scores'
        ? translate(locale, 'sync.titles.scoreChangesFound')
        : translate(locale, 'sync.titles.scheduleChangesFound')
  const summary = preview?.summary

  // A new preview invalidates any previous approvals/inputs.
  useEffect(() => {
    setSelection(EMPTY_SELECTION)
  }, [preview])

  const groups = groupCandidatesByFixture(highlights?.candidates ?? [])
  const counts = selectionCounts(selection)
  const cooldownByFixture = new Map<string, string>()
  const labelByFixture = new Map<string, string>()
  for (const item of highlights?.skipped ?? []) {
    labelByFixture.set(item.fixtureId, item.label)
    if (item.nextSearchAfter) cooldownByFixture.set(item.fixtureId, item.nextSearchAfter)
  }
  for (const target of highlights?.manualTargets ?? []) {
    if (!labelByFixture.has(target.fixtureId)) labelByFixture.set(target.fixtureId, target.label)
  }

  function approveCandidate(candidate: HighlightCandidate) {
    setSelection((current) => approveCandidateInSelection(current, candidate))
  }

  function rejectAllCandidates(fixtureId: string) {
    setSelection((current) => rejectFixtureInSelection(current, fixtureId))
  }

  function undoReject(fixtureId: string) {
    setSelection((current) => undoRejectFixture(current, fixtureId))
  }

  function setManualUrl(fixtureId: string, url: string) {
    setSelection((current) => setManualUrlInSelection(current, fixtureId, url))
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !sync.isBusy) sync.cancel()
        }}
      >
        <DialogContent className="max-h-[90dvh] gap-0 overflow-hidden p-0 sm:max-w-2xl">
          <DialogHeader className="border-b border-border px-5 py-4">
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wide text-brand">
              {title}
            </DialogTitle>
            <DialogDescription>
              {hasHighlightOptionsInPreview
                ? translate(locale, 'sync.titles.reviewDescription')
                : syncMessages(locale).preview}
            </DialogDescription>
          </DialogHeader>

          {preview && (
            <div className="flex max-h-[58dvh] flex-col gap-3 overflow-y-auto px-5 py-4">
              <div className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                {summary && (
                  <p className="font-medium text-foreground">
                    {translate(locale, 'sync.summary.checkedMatches', {
                      count: summary.checked,
                      noun: translate(
                        locale,
                        summary.checked === 1 ? 'common.match' : 'common.matches',
                      ).toLowerCase(),
                    })}{' '}
                    ·{' '}
                    {translate(locale, 'sync.summary.updates', {
                      count: summary.changed,
                      noun: translate(
                        locale,
                        summary.changed === 1 ? 'common.update' : 'common.updates',
                      ).toLowerCase(),
                    })}{' '}
                    ·{' '}
                    {translate(locale, 'sync.summary.createdNew', { count: summary.created })} ·{' '}
                    {translate(locale, 'sync.summary.alreadyUpToDate', {
                      count: summary.unchanged,
                    })}
                  </p>
                )}
                <p className="mt-0.5">
                  {translate(locale, 'sync.summary.githubData', {
                    count: preview.base.fixtureCount,
                    path: preview.base.path,
                    branch: preview.base.branch,
                  })}
                </p>
              </div>

              {preview.warnings.length > 0 && (
                <ul className="flex flex-col gap-1 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  {preview.warnings.map((warning) => (
                    <li key={warning}>{localizeKnownText(locale, warning)}</li>
                  ))}
                </ul>
              )}

              {preview.changes.map((change) => (
                <ChangeCard key={`${change.kind}-${change.fixtureId}`} change={change} />
              ))}

              {highlights && (
                <section
                  aria-label={translate(locale, 'sync.highlights.preview')}
                  className="flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-1">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wide text-brand">
                      {translate(locale, 'highlights.title')}
                    </h3>
                    <span className="text-[11px] text-muted-foreground">
                      {translate(locale, 'sync.highlights.searched', {
                        count: highlights.search.searched,
                      })}{' '}
                      ·{' '}
                      {translate(locale, 'sync.highlights.candidates', {
                        count: highlights.candidates.length,
                      })}{' '}
                      ·{' '}
                      {translate(locale, 'sync.highlights.manualOptions', {
                        count: highlights.manualTargets.length,
                      })}
                    </span>
                  </div>

                  {highlights.candidates.length === 0 && highlights.manualTargets.length === 0 && (
                    <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                      {translate(locale, 'sync.highlights.noAutomatic')}
                    </p>
                  )}

                  {highlights.searchStateChanged && (
                    <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                      {translate(locale, 'sync.highlights.searchStateChanged')}
                    </p>
                  )}

                  {groups.map((group) => {
                    const decision = fixtureDecision({
                      fixtureId: group.fixtureId,
                      candidates: group.candidates,
                      selection,
                      cooldownUntil: cooldownByFixture.get(group.fixtureId),
                    })
                    const manualOverride = !!selection.manualUrls[group.fixtureId]?.trim()
                    return (
                      <FixtureGroup
                        key={group.fixtureId}
                        fixtureId={group.fixtureId}
                        label={labelByFixture.get(group.fixtureId) ?? `#${group.fixtureId}`}
                        candidates={group.candidates}
                        decision={decision}
                        manualOverride={manualOverride}
                        onApprove={approveCandidate}
                        onRejectAll={() => rejectAllCandidates(group.fixtureId)}
                        onUndoReject={() => undoReject(group.fixtureId)}
                      />
                    )
                  })}

                  {highlights.manualTargets.length > 0 && (
                    <details
                      className="rounded-md border border-border px-3 py-2 text-xs"
                      open={highlights.candidates.length === 0}
                    >
                      <summary className="cursor-pointer font-semibold">
                        {translate(locale, 'sync.highlights.manualTitle', {
                          count: highlights.manualTargets.length,
                        })}
                      </summary>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {translate(locale, 'sync.highlights.manualPriority')}
                      </p>
                      <div className="mt-2 flex flex-col gap-2">
                        {highlights.manualTargets.map((target) => (
                          <div
                            key={target.fixtureId}
                            className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-2"
                          >
                            <label
                              htmlFor={`manual-${target.fixtureId}`}
                              className="text-[11px] font-medium text-foreground"
                            >
                              {target.label}
                            </label>
                            <Input
                              id={`manual-${target.fixtureId}`}
                              type="url"
                              inputMode="url"
                              placeholder="https://www.youtube.com/watch?v=…"
                              value={selection.manualUrls[target.fixtureId] ?? ''}
                              onChange={(event) => setManualUrl(target.fixtureId, event.target.value)}
                              className="h-8 text-xs"
                            />
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  {highlights.skipped.length > 0 && (
                    <details className="rounded-md border border-border px-3 py-2 text-xs">
                      <summary className="cursor-pointer font-semibold">
                        {translate(locale, 'sync.highlights.skipped', {
                          count: highlights.skipped.length,
                          noun: translate(
                            locale,
                            highlights.skipped.length === 1 ? 'sync.highlights.resultWas' : 'sync.highlights.resultsWere',
                          ),
                        })}
                      </summary>
                      <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
                        {highlights.skipped.map((item) => (
                          <li key={`${item.fixtureId}-${item.label}-${item.reason}`}>
                            <span className="font-medium text-foreground">{item.label}</span> —{' '}
                            {localizeKnownText(locale, item.reason)}
                            {item.nextSearchAfter
                              ? ` (${translate(locale, 'sync.decisions.cooldownUntil', {
                                  date: formatWib(item.nextSearchAfter),
                                })})`
                              : ''}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </section>
              )}

              {preview.skipped.length > 0 && (
                <details className="rounded-md border border-border px-3 py-2 text-xs">
                  <summary className="cursor-pointer font-semibold">
                    {translate(locale, 'sync.highlights.skippedSource', {
                      count: preview.skipped.length,
                      noun: translate(
                        locale,
                        preview.skipped.length === 1 ? 'sync.highlights.matchWas' : 'sync.highlights.matchesWere',
                      ),
                    })}
                  </summary>
                  <ul className="mt-2 flex flex-col gap-1.5 text-muted-foreground">
                    {preview.skipped.map((item) => (
                      <li key={`${item.match}-${item.date ?? ''}-${item.reason}`}>
                        <span className="font-medium text-foreground">{item.match}</span>
                        {item.date ? ` (${item.date})` : ''} —{' '}
                        {localizeKnownText(locale, item.reason)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <details className="rounded-md border border-border px-3 py-2 text-xs">
                <summary className="cursor-pointer font-semibold">
                  {translate(locale, 'sync.highlights.sourcesChecked', {
                    count: preview.reports.length,
                  })}
                </summary>
                <ul className="mt-2 flex flex-col gap-1.5">
                  {preview.reports.map((report) => (
                    <li key={report.name} className="flex flex-wrap items-baseline gap-x-2">
                      <span
                        className={cn(
                          'font-medium',
                          report.ok
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-red-700 dark:text-red-300',
                        )}
                      >
                        {report.ok ? 'OK' : localizeKnownText(locale, 'FAILED')}
                      </span>
                      <span className="text-foreground">{report.name}</span>
                      <span className="text-muted-foreground">
                        {translate(locale, 'sync.highlights.matchesFound', {
                          count: report.found,
                          noun: translate(
                            locale,
                            report.found === 1 ? 'common.match' : 'common.matches',
                          ).toLowerCase(),
                        })}{' '}
                        · {report.durationMs} ms
                        {report.error ? ` · ${localizeKnownText(locale, report.error)}` : ''}
                        {report.note ? ` · ${localizeKnownText(locale, report.note)}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/50 px-5 py-3">
            {hasHighlightOptionsInPreview && !committing && (
              <span className="mr-auto text-[11px] text-muted-foreground">
                {translate(locale, 'sync.decisions.counts', {
                  approved: counts.approved,
                  rejected: counts.rejected,
                })}
                {counts.manual > 0
                  ? ` · ${translate(locale, 'sync.decisions.manualCount', { count: counts.manual })}`
                  : ''}
              </span>
            )}
            {sync.authenticated === true && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void sync.logout()}
                disabled={committing}
              >
                {translate(locale, 'sync.actions.signOut')}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={sync.cancel} disabled={committing}>
              {translate(locale, 'sync.actions.cancel')}
            </Button>
            <Button
              size="sm"
              onClick={() => void sync.confirm(hasHighlightOptionsInPreview ? selection : undefined)}
              disabled={committing || !sync.token}
            >
              {committing && <Loader2 className="animate-spin" aria-hidden />}
              {translate(
                locale,
                committing ? 'sync.actions.committing' : 'sync.actions.confirmCommit',
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={authOpen}
        onOpenChange={(next) => {
          if (!next) sync.dismiss()
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{translate(locale, 'sync.actions.adminPasswordRequired')}</DialogTitle>
            <DialogDescription>
              {translate(locale, 'sync.actions.adminPasswordDescription')}
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void (async () => {
                const signedIn = await sync.login(adminPassword)
                if (signedIn) {
                  setAdminPassword('')
                  sync.retry()
                }
              })()
            }}
          >
            <Input
              type="password"
              value={adminPassword}
              onChange={(event) => setAdminPassword(event.target.value)}
              placeholder={translate(locale, 'sync.actions.adminPasswordPlaceholder')}
              aria-label={translate(locale, 'sync.actions.adminPasswordPlaceholder')}
              autoComplete="current-password"
              disabled={sync.authSubmitting}
            />
            {(sync.authMessage ?? sync.detail) && (
              <p className="text-xs text-red-700 dark:text-red-300" role="alert">
                {sync.authMessage ?? sync.detail}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={sync.dismiss}
                disabled={sync.authSubmitting}
              >
                {translate(locale, 'sync.actions.cancel')}
              </Button>
              <Button type="submit" size="sm" disabled={!adminPassword || sync.authSubmitting}>
                {sync.authSubmitting && <Loader2 className="animate-spin" aria-hidden />}
                {translate(
                  locale,
                  sync.authSubmitting ? 'sync.actions.signingIn' : 'sync.actions.signInRetry',
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
