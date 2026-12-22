'use client'

import { useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { UserRound } from 'lucide-react'
import { useAnimatedValue } from '@/hooks/use-animated-value'
import { useInViewOnce } from '@/hooks/use-in-view'
import { useLanguage } from '@/components/language-provider'
import { COMPETITION_MAP } from '@/lib/competitions'
import { playerPortrait } from '@/lib/player-portraits'
import { resultLetter, resultName, translate, type Locale } from '@/lib/i18n'
import {
  clampSeasonStatsPage,
  SEASON_STATS_PAGES,
  seasonStatsPageAfterSwipe,
  stepSeasonStatsPage,
  type SeasonStatsPage,
} from '@/lib/season-carousel'
import {
  formatSignedNumber,
  isSeasonStatsAnimationActive,
  seasonRowEntrance,
  seasonStaggerDelay,
  sharedScalePercent,
  SEASON_RESULT_STAGGER_MS,
  SEASON_ROW_STAGGER_MS,
} from '@/lib/season-stats-animation'
import {
  computeSeasonStatistics,
  goalDifference,
  topScorerRows,
  type ScorerRow,
} from '@/lib/season-stats'
import type { CompetitionId, Fixture } from '@/lib/types'
import { cn } from '@/lib/utils'

interface SeasonStatisticsCardProps {
  fixtures: Fixture[]
  competition: CompetitionId | 'ALL'
  /** Exposed for deterministic tests and future deep links. */
  initialPage?: number
}

const RESULT_ITEMS = [
  {
    code: 'W' as const,
    tone: 'text-emerald-700 dark:text-emerald-300',
    bg: 'bg-emerald-500/10',
    bar: 'bg-emerald-500',
  },
  {
    code: 'D' as const,
    tone: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-500/10',
    bar: 'bg-amber-500',
  },
  {
    code: 'L' as const,
    tone: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-500/10',
    bar: 'bg-rose-500',
  },
]

const PAGE_LABEL_KEYS: Record<SeasonStatsPage, string> = {
  scorers: 'seasonStats.topScorers',
  goals: 'match.goals',
  results: 'seasonStats.results',
}

const TOP_SCORER_ROWS = 5

export function SeasonStatisticsCard({
  fixtures,
  competition,
  initialPage = 0,
}: SeasonStatisticsCardProps) {
  const { locale } = useLanguage()
  const [page, setPage] = useState(() => clampSeasonStatsPage(initialPage))
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const { ref: sectionRef, inView } = useInViewOnce<HTMLElement>()

  const stats = useMemo(
    () => computeSeasonStatistics(fixtures, { competition, limit: TOP_SCORER_ROWS }),
    [competition, fixtures],
  )
  const competitionLabel =
    competition === 'ALL'
      ? translate(locale, 'app.allCompetitions')
      : COMPETITION_MAP[competition].name
  const hasCompletedMatches = stats.results.finished > 0
  const totalResults = stats.results.w + stats.results.d + stats.results.l
  const rows = topScorerRows(stats.topScorers, TOP_SCORER_ROWS)
  const resultItems = [
    { ...RESULT_ITEMS[0], value: stats.results.w },
    { ...RESULT_ITEMS[1], value: stats.results.d },
    { ...RESULT_ITEMS[2], value: stats.results.l },
  ]

  function goToPage(next: number) {
    setPage(clampSeasonStatsPage(next))
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    let next: number | null = null
    if (event.key === 'ArrowRight') next = stepSeasonStatsPage(page, 1)
    else if (event.key === 'ArrowLeft') next = stepSeasonStatsPage(page, -1)
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = SEASON_STATS_PAGES.length - 1
    if (next === null) return

    event.preventDefault()
    setPage(next)
    tabRefs.current[next]?.focus()
  }

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    const touch = event.touches[0]
    swipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    const start = swipeStart.current
    const touch = event.changedTouches[0]
    swipeStart.current = null
    if (!start || !touch) return

    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (Math.abs(deltaX) <= Math.abs(deltaY)) return

    setPage((current) => seasonStatsPageAfterSwipe(current, deltaX))
  }

  const pages = SEASON_STATS_PAGES.map((id, index) => {
    const active = isSeasonStatsAnimationActive(index === page, inView)
    return {
      id,
      label: translate(locale, PAGE_LABEL_KEYS[id]),
      content:
        id === 'scorers' ? (
          <TopScorersPage
            locale={locale}
            rows={rows}
            hasCompletedMatches={hasCompletedMatches}
            active={active}
          />
        ) : id === 'goals' ? (
          <GoalsPage
            locale={locale}
            goalsFor={stats.goalsFor}
            goalsAgainst={stats.goalsAgainst}
            hasCompletedMatches={hasCompletedMatches}
            active={active}
          />
        ) : (
          <ResultsPage
            locale={locale}
            results={resultItems}
            totalResults={totalResults}
            finished={stats.results.finished}
            active={active}
          />
        ),
    }
  })

  return (
    <section
      ref={sectionRef}
      aria-label={`${translate(locale, 'seasonStats.title')} · ${competitionLabel}`}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-md border border-persib-blue bg-card shadow-[0_1px_2px_rgba(23,27,135,0.08),0_4px_16px_-8px_rgba(23,27,135,0.25)]"
    >
      <header className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-persib-blue px-3 py-1.5 text-white">
        <h2 className="font-display text-base font-bold uppercase tracking-wide">
          {translate(locale, 'seasonStats.title')}
        </h2>
        <span className="text-right text-[10px] font-semibold uppercase tracking-widest text-white/70">
          {competitionLabel}
        </span>
      </header>

      <div
        data-season-stats-viewport
        className="relative min-h-0 flex-1 touch-pan-y overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          swipeStart.current = null
        }}
      >
        <div
          className="flex h-full transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{ transform: `translateX(-${page * 100}%)` }}
        >
          {pages.map((item, index) => {
            const active = index === page
            const contentAnimated = isSeasonStatsAnimationActive(active, inView)
            return (
              <div
                key={item.id}
                id={`season-stats-panel-${item.id}`}
                role="tabpanel"
                aria-labelledby={`season-stats-tab-${item.id}`}
                aria-hidden={!active}
                inert={!active}
                data-season-stats-page={item.id}
                data-active={active ? 'true' : 'false'}
                data-season-enter={contentAnimated ? 'true' : 'false'}
                className="flex h-full w-full shrink-0 flex-col overflow-hidden"
              >
                {item.content}
              </div>
            )
          })}
        </div>
      </div>

      <nav
        aria-label={translate(locale, 'seasonStats.pagesAria')}
        className="shrink-0 border-t border-border bg-card px-3 py-1.5"
      >
        <div
          role="tablist"
          className="flex items-center justify-center gap-1"
          onKeyDown={handleTabKeyDown}
        >
          {pages.map((item, index) => {
            const active = index === page
            return (
              <button
                key={item.id}
                ref={(node) => {
                  tabRefs.current[index] = node
                }}
                id={`season-stats-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`season-stats-panel-${item.id}`}
                aria-label={item.label}
                title={item.label}
                tabIndex={active ? 0 : -1}
                onClick={() => goToPage(index)}
                className="group flex size-7 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-card"
              >
                <span
                  aria-hidden
                  className={cn(
                    'size-2 rounded-full transition-all duration-200',
                    active
                      ? 'scale-125 bg-brand'
                      : 'bg-muted-foreground/30 group-hover:bg-muted-foreground/60',
                  )}
                />
              </button>
            )
          })}
        </div>
      </nav>
    </section>
  )
}

function PageHeading({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-baseline justify-between gap-2 px-3 pt-2">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {children}
      </h3>
      {aside && (
        <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
          {aside}
        </span>
      )}
    </div>
  )
}

/** Local portrait with a person-icon fallback for empty/unknown image slots. */
function PlayerAvatar({ playerId }: { playerId: string | null }) {
  const [failed, setFailed] = useState(false)
  const src = playerId ? playerPortrait(playerId) : null

  if (!src || failed) {
    return <UserRound aria-hidden className="size-4" strokeWidth={1.75} />
  }

  return (
    <Image
      src={src}
      alt=""
      aria-hidden
      width={32}
      height={32}
      sizes="32px"
      className="size-full rounded-full object-cover"
      onError={() => setFailed(true)}
    />
  )
}

function TopScorersPage({
  locale,
  rows,
  hasCompletedMatches,
  active,
}: {
  locale: Locale
  rows: (ScorerRow | null)[]
  hasCompletedMatches: boolean
  active: boolean
}) {
  return (
    <>
      <PageHeading aside={translate(locale, 'match.goals')}>
        {translate(locale, 'seasonStats.topScorers')}
      </PageHeading>
      <ol
        aria-label={translate(locale, 'seasonStats.topScorers')}
        className="flex min-h-0 flex-1 flex-col gap-1.5 px-2.5 pb-2.5 pt-1.5"
      >
        {rows.map((row, index) => (
          <li
            key={row?.playerId ?? `empty-${index}`}
            className={cn(
              'flex min-h-0 flex-1 items-center gap-2.5 rounded-md border px-2.5',
              seasonRowEntrance(index),
              row
                ? 'border-border/70 bg-muted/40'
                : 'border-dashed border-border/60 bg-transparent',
            )}
            style={{ animationDelay: `${seasonStaggerDelay(index, SEASON_ROW_STAGGER_MS)}ms` }}
          >
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-full ring-1',
                row
                  ? 'bg-background text-brand ring-border'
                  : 'bg-muted text-muted-foreground/50 ring-border/60',
              )}
            >
              <PlayerAvatar playerId={row?.playerId ?? null} />
            </span>
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-sm font-semibold',
                !row && 'font-normal italic text-muted-foreground',
              )}
            >
              {row ? row.displayName : '—'}
            </span>
            <ScorerGoal
              goals={row?.goals ?? 0}
              hasPlayer={row !== null}
              active={active}
            />
          </li>
        ))}
      </ol>
      {!hasCompletedMatches && (
        <p className="shrink-0 px-3 pb-2 text-[10px] italic text-muted-foreground">
          {translate(locale, 'seasonStats.noScorers')}
        </p>
      )}
    </>
  )
}

function ScorerGoal({
  goals,
  hasPlayer,
  active,
}: {
  goals: number
  hasPlayer: boolean
  active: boolean
}) {
  const animated = useAnimatedValue(goals, active)
  return (
    <span
      className={cn(
        'w-6 shrink-0 text-right font-display text-lg font-bold leading-none tabular-nums',
        hasPlayer ? 'text-brand' : 'text-muted-foreground/50',
      )}
    >
      {hasPlayer ? Math.round(animated) : '—'}
    </span>
  )
}

function GoalsPage({
  locale,
  goalsFor,
  goalsAgainst,
  hasCompletedMatches,
  active,
}: {
  locale: Locale
  goalsFor: number
  goalsAgainst: number
  hasCompletedMatches: boolean
  active: boolean
}) {
  const animatedFor = useAnimatedValue(hasCompletedMatches ? goalsFor : 0, active)
  const animatedAgainst = useAnimatedValue(hasCompletedMatches ? goalsAgainst : 0, active)
  const difference = goalDifference(goalsFor, goalsAgainst)
  const animatedDifference = useAnimatedValue(hasCompletedMatches ? difference : 0, active)
  const scale = Math.max(goalsFor, goalsAgainst)
  const differenceTone =
    difference > 0
      ? 'text-brand'
      : difference < 0
        ? 'text-rose-700 dark:text-rose-300'
        : 'text-muted-foreground'

  return (
    <>
      <PageHeading>{translate(locale, 'match.goals')}</PageHeading>
      <div className="flex min-h-0 flex-1 flex-col justify-evenly gap-3 px-2.5 pb-3 pt-1.5">
        <div
          role="group"
          aria-label={translate(locale, 'match.goals')}
          className="grid grid-cols-2 gap-2.5"
        >
          <GoalMetric
            code="GF"
            label={translate(locale, 'seasonStats.scored')}
            value={hasCompletedMatches ? Math.round(animatedFor) : '—'}
            percent={sharedScalePercent(goalsFor, scale)}
            scale={hasCompletedMatches ? scale : null}
            active={active}
            tone="text-brand"
            barTone="bg-brand"
          />
          <GoalMetric
            code="GA"
            label={translate(locale, 'seasonStats.conceded')}
            value={hasCompletedMatches ? Math.round(animatedAgainst) : '—'}
            percent={sharedScalePercent(goalsAgainst, scale)}
            scale={hasCompletedMatches ? scale : null}
            active={active}
            tone="text-rose-700 dark:text-rose-300"
            barTone="bg-rose-500"
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/40 px-3.5 py-3">
          <div className="min-w-0">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {translate(locale, 'seasonStats.goalDifference')}
            </span>
            <span className="block text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70">
              GD
            </span>
          </div>
          <span
            className={cn(
              'min-w-14 text-right font-display text-4xl font-bold leading-none tabular-nums',
              differenceTone,
            )}
          >
            {hasCompletedMatches ? formatSignedNumber(animatedDifference) : '—'}
          </span>
        </div>
      </div>
    </>
  )
}

function GoalMetric({
  code,
  label,
  value,
  percent,
  scale,
  active,
  tone,
  barTone,
}: {
  code: string
  label: string
  value: number | string
  percent: number
  scale: number | null
  active: boolean
  tone: string
  barTone: string
}) {
  const animatedPercent = useAnimatedValue(percent, active)

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3.5">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          {code}
        </span>
        <span className="truncate text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      </div>
      <span
        className={cn(
          'font-display text-6xl font-bold leading-none tabular-nums',
          tone,
        )}
      >
        {value}
      </span>
      <div className="h-2 overflow-hidden rounded-full bg-muted-foreground/15" aria-hidden>
        <div
          className={cn('h-full rounded-full', barTone)}
          style={{ width: `${animatedPercent}%` }}
        />
      </div>
      <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70 tabular-nums">
        {scale === null ? '—' : `${value} / ${scale}`}
      </span>
    </div>
  )
}

function ResultsPage({
  locale,
  results,
  totalResults,
  finished,
  active,
}: {
  locale: Locale
  results: Array<{
    code: 'W' | 'D' | 'L'
    value: number
    tone: string
    bg: string
    bar: string
  }>
  totalResults: number
  finished: number
  active: boolean
}) {
  const hasCompletedMatches = finished > 0
  const animatedWin = useAnimatedValue(results[0].value, active)
  const animatedDraw = useAnimatedValue(results[1].value, active)
  const animatedLoss = useAnimatedValue(results[2].value, active)
  const barProgress = useAnimatedValue(totalResults > 0 ? 1 : 0, active)
  const animatedValues = [
    Math.round(animatedWin),
    Math.round(animatedDraw),
    Math.round(animatedLoss),
  ]

  return (
    <>
      <PageHeading>{translate(locale, 'seasonStats.results')}</PageHeading>
      <div
        role="group"
        aria-label={translate(locale, 'calendar.resultsAria', {
          w: results[0].value,
          d: results[1].value,
          l: results[2].value,
        })}
        className="grid min-h-0 flex-1 grid-cols-3 gap-2 px-2.5 pb-2 pt-1.5"
      >
        {results.map((item, index) => (
          <div
            key={item.code}
            className={cn(
              'season-result-rise flex min-h-0 flex-col items-center justify-center rounded-md px-1 py-2 text-center',
              item.bg,
            )}
            style={{
              animationDelay: `${seasonStaggerDelay(index, SEASON_RESULT_STAGGER_MS)}ms`,
            }}
          >
            <span
              className={cn('font-display text-3xl font-bold leading-none tabular-nums', item.tone)}
            >
              {hasCompletedMatches ? animatedValues[index] : '—'}
            </span>
            <span
              className={cn(
                'mt-1 text-[10px] font-bold uppercase tracking-widest',
                item.tone,
              )}
            >
              {resultLetter(locale, item.code)}
            </span>
            <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
              {resultName(locale, item.code)}
            </span>
          </div>
        ))}
      </div>
      <div className="shrink-0 px-3 pb-2">
        <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          {totalResults > 0 &&
            results.map((item) => (
              <span
                key={item.code}
                className={item.bar}
                style={{
                  width: `${(item.value / totalResults) * 100 * barProgress}%`,
                }}
              />
            ))}
        </div>
        <p className="mt-1.5 text-[10px] text-muted-foreground">
          {hasCompletedMatches
            ? translate(
                locale,
                finished === 1 ? 'seasonStats.basedOnOne' : 'seasonStats.basedOn',
                { count: finished },
              )
            : translate(locale, 'seasonStats.noMatches')}
        </p>
      </div>
    </>
  )
}
