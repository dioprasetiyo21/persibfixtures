'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, CalendarX2, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/calendar'
import { CalendarToolbar } from '@/components/calendar-toolbar'
import { CompetitionFilter } from '@/components/competition-filter'
import { DashboardStats } from '@/components/dashboard-stats'
import { useLanguage } from '@/components/language-provider'
import { MatchDetailsModal } from '@/components/match-details-modal'
import { MatchList } from '@/components/match-list'
import { SeasonStatisticsCard } from '@/components/season-statistics-card'
import { SiteHeader } from '@/components/site-header'
import { SundaFlagStrip, SundaMotif } from '@/components/sunda-motif'
import { SyncDialog } from '@/components/sync-dialog'
import { UpcomingStrip } from '@/components/upcoming-strip'
import { useFixtures } from '@/hooks/use-fixtures'
import { useSync } from '@/hooks/use-sync'
import { exportCSV, exportICS } from '@/lib/export'
import {
  isAwaitingResult,
  isCompleted,
  isUpcoming,
  matchesCompetition,
  matchesQuery,
  monthKey,
  resultCounts,
  seasonMonths,
  sortFixtures,
  todayKeyWIB,
} from '@/lib/fixtures'
import { localizeKnownText, translate } from '@/lib/i18n'
import type { CompetitionId, Fixture, ViewMode } from '@/lib/types'

export function PersibCalendarApp() {
  const { locale } = useLanguage()
  const { data, error, isLoading, mutate } = useFixtures()
  const sync = useSync({
    locale,
    onCommitted: async () => {
      await mutate()
    },
  })
  const [competition, setCompetition] = useState<CompetitionId | 'ALL'>('ALL')
  const [view, setView] = useState<ViewMode>('season')
  const [query, setQuery] = useState('')
  const [focusOverride, setFocusOverride] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const todayKey = todayKeyWIB()
  const months = useMemo(
    () => (data ? seasonMonths(data.meta.seasonStart, data.meta.seasonEnd) : []),
    [data],
  )
  const defaultMonth = months.includes(monthKey(todayKey)) ? monthKey(todayKey) : (months[0] ?? '')
  const focusMonth = focusOverride ?? defaultMonth

  const all = useMemo(() => sortFixtures(data?.fixtures ?? []), [data])
  // Competition scope for the season statistics; the free-text search must not
  // change aggregate totals.
  const competitionFixtures = useMemo(
    () => all.filter((f) => matchesCompetition(f, competition)),
    [all, competition],
  )
  const filtered = useMemo(
    () => competitionFixtures.filter((f) => matchesQuery(f, query, locale)),
    [competitionFixtures, locale, query],
  )
  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const f of all) c[f.competition] = (c[f.competition] ?? 0) + 1
    return c
  }, [all])

  const selected = useMemo(() => all.find((f) => f.id === selectedId) ?? null, [all, selectedId])
  const selectedHighlight = useMemo(
    () => (selectedId && data?.highlights ? data.highlights[selectedId] ?? null : null),
    [selectedId, data?.highlights],
  )
  const setSelected = (f: Fixture | null) => setSelectedId(f?.id ?? null)

  const upcoming = all.filter((f) => isUpcoming(f))
  const completed = all.filter(isCompleted)
  const pendingCount = all.filter((f) => isAwaitingResult(f)).length
  const nextFive = upcoming.filter((f) => f.date).slice(0, 5)
  const next = nextFive[0] ?? null
  const record = resultCounts(completed)

  async function handleRefresh() {
    await sync.start('scores')
  }

  function startSync(kind: 'schedule' | 'scores') {
    void sync.start(kind)
  }

  function scrollToMonth(m: string) {
    requestAnimationFrame(() => {
      document
        .getElementById(`month-${m}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'center' })
    })
  }

  function changeMonth(m: string) {
    setFocusOverride(m)
    if (view === 'season') scrollToMonth(m)
  }

  function goToday() {
    const m = months.includes(monthKey(todayKey)) ? monthKey(todayKey) : months[0]
    if (view !== 'month') setView('season')
    setFocusOverride(m)
    scrollToMonth(m)
  }

  const listFixtures =
    view === 'upcoming' ? filtered.filter((f) => isUpcoming(f)) : filtered.filter(isCompleted)
  const undated = filtered.filter((f) => !f.date)
  const hasFilters = competition !== 'ALL' || query !== ''
  // A competition can legitimately have no fixtures yet (e.g. Piala Indonesia).
  // Still show the Full Season grid so its zeroed statistics card is visible.
  const emptySeasonCompetition =
    all.length > 0 && competitionFixtures.length === 0 && view === 'season'

  return (
    <>
      <SiteHeader
        meta={data?.meta}
        next={next}
        onSelect={setSelected}
        lastCheckedAt={data?.refreshedAt ?? data?.meta.lastUpdated}
        busyKind={sync.busyKind}
        onRefreshSchedule={() => startSync('schedule')}
        onRefreshScores={() => startSync('scores')}
      />

      <main className="mx-auto flex max-w-[1600px] flex-col gap-6 px-4 py-6 md:px-6">
        {error ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-10 text-center dark:border-red-500/30 dark:bg-red-500/10"
          >
            <AlertTriangle className="size-8 text-red-600 dark:text-red-400" aria-hidden />
            <p className="font-semibold text-red-900 dark:text-red-200">
              {translate(locale, 'errors.couldNotLoadFixtures')}
            </p>
            <p className="text-sm text-red-800/80 dark:text-red-200/80">
              {localizeKnownText(locale, error.message)}
            </p>
            <Button variant="outline" size="sm" onClick={() => mutate()}>
              <RotateCw aria-hidden /> {translate(locale, 'common.retry')}
            </Button>
          </div>
        ) : isLoading || !data ? (
          <LoadingState />
        ) : (
          <>
            <section className="relative overflow-hidden rounded-2xl border border-border bg-card px-5 py-5 shadow-sm sm:px-6">
              <SundaMotif className="absolute -right-8 -top-6 h-40 w-64 opacity-15 dark:opacity-20" />
              <div className="relative flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="max-w-3xl">
                  <div className="mb-2 flex items-center gap-2">
                    <SundaFlagStrip className="h-1.5 w-12" />
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                      {translate(locale, 'app.identityTag')}
                    </p>
                  </div>
                  <h2 className="font-display text-3xl font-bold uppercase tracking-tight text-brand sm:text-4xl">
                    {translate(locale, 'app.identityTitle')}
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    {translate(locale, 'app.identityBody')}
                  </p>
                </div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-sunda-gold">
                  EX UNDIS SOL
                </p>
              </div>
            </section>
            <DashboardStats
              total={all.length}
              upcoming={upcoming.length}
              completed={completed.length}
              competitions={Object.keys(counts).length}
              record={record}
              next={next}
            />
            <UpcomingStrip fixtures={nextFive} onSelect={setSelected} />

            <section
              aria-label={translate(locale, 'nav.seasonCalendar')}
              className="flex flex-col gap-3"
            >
              <div className="no-print sticky top-0 z-20 -mx-4 flex flex-col gap-2.5 border-b border-border bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
                <CalendarToolbar
                  view={view}
                  onViewChange={setView}
                  months={months}
                  focusMonth={focusMonth}
                  onMonthChange={changeMonth}
                  onToday={goToday}
                  query={query}
                  onQueryChange={setQuery}
                  onPrint={() => window.print()}
                  onCSV={() => exportCSV(filtered, locale)}
                  onICS={() => exportICS(filtered, 'persib-2026-27.ics', locale)}
                  onRefreshSchedule={() => startSync('schedule')}
                  onRefreshScores={() => startSync('scores')}
                  busyKind={sync.busyKind}
                  pendingCount={pendingCount}
                />
                <CompetitionFilter value={competition} onChange={setCompetition} counts={counts} />
              </div>

              <p className="text-xs text-muted-foreground">
                {translate(locale, 'calendar.allKickoffNote')}{' '}
                <span className="font-semibold">*</span>{' '}
                {translate(locale, 'calendar.provisionalKickoffNote')}{' '}
                {translate(locale, 'calendar.knockoutNote')}
                {hasFilters &&
                  ` ${translate(locale, 'calendar.showingFilter', {
                    shown: filtered.length,
                    total: all.length,
                  })}`}
              </p>
              <p role="status" aria-live="polite" className="-mt-1 text-xs text-muted-foreground">
                {sync.message ? (
                  <span
                    className={
                      sync.phase === 'error'
                        ? 'font-semibold text-red-700 dark:text-red-300'
                        : sync.phase === 'success'
                          ? 'font-semibold text-emerald-700 dark:text-emerald-300'
                          : 'font-semibold text-brand'
                    }
                  >
                    {sync.message}
                    {sync.detail && (
                      <span className="font-normal text-red-700 dark:text-red-300">
                        {' '}
                        · {sync.detail}
                      </span>
                    )}
                    {sync.result?.commit && (
                      <>
                        {' '}
                        <a
                          href={sync.result.commit.url}
                          target="_blank"
                          rel="noreferrer"
                          className="underline underline-offset-2"
                        >
                          {translate(locale, 'notices.viewCommit', {
                            sha: sync.result.commit.sha.slice(0, 7),
                          })}
                        </a>
                      </>
                    )}
                    {sync.phase === 'success' && !!sync.result?.warnings?.length && (
                      <span className="block font-normal text-amber-700 dark:text-amber-300">
                        {translate(locale, 'notices.warnings')}{' '}
                        {sync.result.warnings
                          .map((warning) => localizeKnownText(locale, warning))
                          .join(' · ')}
                      </span>
                    )}
                    {sync.phase === 'error' && (
                      <button
                        type="button"
                        onClick={sync.retry}
                        className="ml-2 underline underline-offset-2"
                        disabled={sync.isBusy}
                      >
                        {translate(locale, 'common.retry')}
                      </button>
                    )}
                    {sync.phase === 'success' && (
                      <button
                        type="button"
                        onClick={sync.dismiss}
                        className="ml-2 font-normal underline underline-offset-2"
                      >
                        {translate(locale, 'common.dismiss')}
                      </button>
                    )}
                  </span>
                ) : pendingCount > 0 ? (
                  translate(
                    locale,
                    pendingCount === 1 ? 'notices.pendingScore' : 'notices.pendingScorePlural',
                    {
                      count: pendingCount,
                      noun: translate(
                        locale,
                        pendingCount === 1 ? 'common.match' : 'common.matches',
                      ).toLowerCase(),
                    },
                  )
                ) : (
                  translate(locale, 'notices.autoScores')
                )}
                {data?.scores?.error && (
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    {' '}
                    ·{' '}
                    {translate(locale, 'notices.liveScoreOverlayUnavailable', {
                      error: data.scores.error,
                    })}
                  </span>
                )}
                {data?.datasetError && (
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    {' '}
                    ·{' '}
                    {translate(locale, 'notices.bundledData', {
                      error: data.datasetError,
                    })}
                  </span>
                )}
              </p>

              {filtered.length === 0 && !emptySeasonCompetition ? (
                <EmptyState
                  onReset={() => {
                    setCompetition('ALL')
                    setQuery('')
                  }}
                />
              ) : view === 'season' || view === 'month' ? (
                <>
                  <Calendar
                    months={months}
                    fixtures={filtered}
                    todayKey={todayKey}
                    focusMonth={focusMonth}
                    mode={view}
                    onSelect={setSelected}
                    leading={
                      <SeasonStatisticsCard
                        fixtures={competitionFixtures}
                        competition={competition}
                      />
                    }
                  />
                  {undated.length > 0 && (
                    <div className="mt-2">
                      <h3 className="mb-2 font-display text-lg font-bold uppercase tracking-wide text-brand">
                        {translate(locale, 'common.dateTba')}
                      </h3>
                      <MatchList fixtures={undated} onSelect={setSelected} />
                    </div>
                  )}
                </>
              ) : listFixtures.length === 0 ? (
                <EmptyState
                  onReset={() => {
                    setCompetition('ALL')
                    setQuery('')
                  }}
                />
              ) : (
                <MatchList fixtures={listFixtures} onSelect={setSelected} />
              )}
            </section>

            <footer className="border-t border-border pt-5 text-xs leading-relaxed text-muted-foreground">
              <div className="mb-4 rounded-xl border border-border/70 bg-card/60 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <SundaFlagStrip className="h-1.5 w-10" />
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand">
                    {translate(locale, 'footer.identityTitle')}
                  </p>
                </div>
                <p className="max-w-3xl">{translate(locale, 'footer.identityBody')}</p>
                <p className="mt-2 text-[11px] text-muted-foreground/90">{translate(locale, 'footer.identityNote')}</p>
              </div>
              <p>{localizeKnownText(locale, data.meta.notes ?? '')}</p>
              <p className="mt-1">
                {translate(locale, 'footer.dataPrefix')}{' '}
                <code className="rounded bg-muted px-1">data/fixtures.json</code>{' '}
                {translate(locale, 'footer.dataSuffix')}{' '}
                <code className="rounded bg-muted px-1">FIXTURES_SOURCE_URL</code>.{' '}
                {translate(locale, 'footer.disclaimer')}
              </p>
            </footer>
          </>
        )}
      </main>

      <MatchDetailsModal
        fixture={selected}
        onOpenChange={(o) => !o && setSelected(null)}
        onRefreshScores={handleRefresh}
        isRefreshing={sync.busyKind === 'scores'}
        highlight={selectedHighlight}
      />

      <SyncDialog sync={sync} />
    </>
  )
}

function LoadingState() {
  const { locale } = useLanguage()
  return (
    <div
      aria-busy="true"
      aria-label={translate(locale, 'loading.fixtures')}
      className="flex flex-col gap-6"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-[440px] animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    </div>
  )
}

function EmptyState({ onReset }: { onReset: () => void }) {
  const { locale } = useLanguage()
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card p-12 text-center">
      <CalendarX2 className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-semibold">{translate(locale, 'empty.noMatchesFound')}</p>
      <p className="text-sm text-muted-foreground">{translate(locale, 'empty.tryDifferent')}</p>
      <Button variant="outline" size="sm" onClick={onReset}>
        {translate(locale, 'empty.resetFilters')}
      </Button>
    </div>
  )
}
