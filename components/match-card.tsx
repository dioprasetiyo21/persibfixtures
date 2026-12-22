'use client'

import { House, MapPin, Plane } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { TeamLogo } from '@/components/team-crest'
import { COMPETITION_MAP } from '@/lib/competitions'
import {
  formatShortDate,
  isAwaitingResult,
  isLive,
  resultOutcome,
  scoreline,
  shortTeam,
  statusLabel,
  venueLabel,
} from '@/lib/fixtures'
import { resultLetter, translate, type Locale } from '@/lib/i18n'
import { teamLogo } from '@/lib/team-logos'
import type { Fixture } from '@/lib/types'
import { cn } from '@/lib/utils'

interface MatchCardProps {
  fixture: Fixture
  onSelect: (f: Fixture) => void
  variant: 'cell' | 'cell-mini' | 'cell-large' | 'tile' | 'row'
  day?: number
  isToday?: boolean
}

function timeLabel(f: Fixture, locale: Locale) {
  return f.kickoff ?? translate(locale, 'common.tba')
}

function statusLine(f: Fixture, locale: Locale, large = false) {
  const upper = (key: string) => translate(locale, key).toUpperCase()
  if (f.status === 'finished') {
    const outcome = resultOutcome(f)
    return `FT${outcome ? ` · ${resultLetter(locale, outcome)}` : ''}`
  }
  if (isLive(f)) return upper('common.live')
  if (isAwaitingResult(f)) return upper(large ? 'common.awaitingResult' : 'common.pending')
  if (f.status === 'postponed') return upper('common.postponed')
  if (f.status === 'cancelled') return upper('common.cancelled')
  if (f.venueType === 'tba') return upper(f.status === 'tentative' ? 'common.ifQualified' : 'common.tba')
  const ha = upper(f.venueType === 'home' ? 'common.home' : f.venueType === 'away' ? 'common.away' : 'common.neutral')
  return f.kickoff ? ha : `${ha} · ${translate(locale, 'match.koTba')}`
}

function ariaLabel(f: Fixture, locale: Locale) {
  const comp = COMPETITION_MAP[f.competition]
  const score = scoreline(f)
  const vs = translate(locale, 'common.versus')
  const matchup =
    f.venueType === 'away'
      ? `${f.opponent} ${score ?? vs} Persib`
      : `Persib ${score ?? vs} ${f.opponent}`
  return [
    comp.name,
    f.round,
    matchup,
    translate(locale, f.venueType === 'home' ? 'common.home' : f.venueType === 'away' ? 'common.away' : 'common.neutral'),
    formatShortDate(f.date, locale),
    f.kickoff ? `${f.kickoff} WIB` : translate(locale, 'common.kickoffTba'),
    statusLabel(f, new Date(), locale),
  ].join(', ')
}

export function MatchCard({ fixture: f, onSelect, variant, day, isToday }: MatchCardProps) {
  const { locale } = useLanguage()
  const comp = COMPETITION_MAP[f.competition]
  const score = scoreline(f)
  const muted = f.status === 'cancelled' || f.status === 'postponed'
  const style = { backgroundColor: comp.color, color: comp.text }
  const dashed = f.status === 'tentative' || f.status === 'tba'
  const hasLogo = !!teamLogo(f.opponent)
  const vs = translate(locale, 'common.vs')

  if (variant === 'cell' || variant === 'cell-large') {
    const large = variant === 'cell-large'
    return (
      <button
        type="button"
        onClick={() => onSelect(f)}
        aria-label={ariaLabel(f, locale)}
        style={style}
        className={cn(
          'group relative flex h-full w-full flex-col overflow-hidden text-left transition-[filter,transform] hover:brightness-110 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white',
          large ? 'gap-1 p-1 sm:p-2' : 'gap-px px-1 py-0.5',
          muted && 'opacity-60 line-through',
          dashed && 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(255,255,255,0.14)_6px_12px)]',
          isToday && 'ring-2 ring-inset ring-yellow-300',
        )}
      >
        <span className="flex items-start justify-between gap-1">
          <span className={cn('font-semibold tabular-nums', large ? 'text-xs' : 'text-[9px] leading-none')}>
            {day}
          </span>
          <span
            className={cn(
              'flex items-center justify-center rounded-[2px] bg-black/15 font-bold tracking-wider',
              large ? 'size-5' : 'size-3.5',
              large ? 'text-[9px]' : 'text-[7px]',
            )}
            title={translate(
              locale,
              f.venueType === 'away'
                ? 'common.awayMatch'
                : f.venueType === 'home'
                  ? 'common.homeMatch'
                  : f.venueType === 'neutral'
                    ? 'common.neutralVenue'
                    : 'common.venueTba',
            )}
          >
            {f.venueType === 'away' ? (
              <Plane aria-hidden className={large ? 'size-3.5' : 'size-2.5'} />
            ) : f.venueType === 'home' ? (
              <House aria-hidden className={large ? 'size-3.5' : 'size-2.5'} />
            ) : (
              f.venueType === 'neutral' ? 'N' : '?'
            )}
          </span>
        </span>
        <span className="mt-auto flex flex-col items-center text-center">
          <span className={cn('flex items-center justify-center', large ? 'gap-0.5 sm:gap-2' : 'flex-col gap-px')}>
            {hasLogo && (
              <TeamLogo
                name={f.opponent}
                className={large ? 'size-4 sm:size-9' : 'size-[22px]'}
              />
            )}
            <span className="flex flex-col items-center">
              <span
                className={cn(
                  'font-display font-bold tabular-nums leading-none',
                  large ? 'text-[10px] sm:text-xl' : 'text-[13px]',
                )}
              >
                {f.status === 'finished' && score ? score : timeLabel(f, locale)}
                {f.kickoff && !f.kickoffConfirmed && f.status !== 'finished' && (
                  <sup className="ml-px text-[0.6em]" aria-hidden>
                    *
                  </sup>
                )}
              </span>
              <span
                className={cn(
                  'font-bold uppercase tracking-wider opacity-80',
                  large ? 'text-[8px] sm:mt-0.5 sm:text-[10px]' : 'text-[7px] leading-[10px]',
                )}
              >
                {statusLine(f, locale, large)}
              </span>
            </span>
          </span>
          {(large || !hasLogo) && (
            <span
              className={cn(
                'w-full truncate font-semibold uppercase leading-tight',
                large ? 'text-[7px] sm:mt-1 sm:text-sm' : 'text-[8.5px]',
              )}
            >
              {large ? (
                f.venueType === 'away' ? (
                  <>
                    {shortTeam(f.opponent)} {f.status === 'finished' && score ? score : vs} PERSIB
                  </>
                ) : (
                  <>
                    PERSIB {f.status === 'finished' && score ? score : vs} {shortTeam(f.opponent)}
                  </>
                )
              ) : (
                <>
                  {f.venueType === 'away' ? '@ ' : f.venueType === 'tba' ? '' : `${vs} `}
                  {f.opponent === 'TBD' ? f.round.split(' · ')[0] : shortTeam(f.opponent)}
                </>
              )}
            </span>
          )}
        </span>
      </button>
    )
  }

  if (variant === 'cell-mini') {
    return (
      <button
        type="button"
        onClick={() => onSelect(f)}
        aria-label={ariaLabel(f, locale)}
        style={style}
        className="flex min-h-0 w-full flex-1 items-center justify-between gap-1 overflow-hidden rounded-[2px] px-1 text-left text-[8px] font-semibold uppercase leading-tight hover:brightness-110"
      >
        <span className="font-display text-[10px] font-bold tabular-nums">
          {f.status === 'finished' && score ? score : timeLabel(f, locale)}
        </span>
        <span className="flex min-w-0 items-center gap-0.5">
          <TeamLogo name={f.opponent} className="size-3.5" />
          {!hasLogo && <span className="truncate">{shortTeam(f.opponent)}</span>}
        </span>
      </button>
    )
  }

  if (variant === 'tile') {
    return (
      <button
        type="button"
        onClick={() => onSelect(f)}
        aria-label={ariaLabel(f, locale)}
        className="group flex h-full w-full flex-col overflow-hidden rounded-lg border border-border bg-card text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="h-1.5 w-full" style={{ backgroundColor: comp.color }} />
        <span className="flex flex-1 flex-col gap-2 p-3">
          <span className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <span>{formatShortDate(f.date, locale)}</span>
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-bold"
              style={{ backgroundColor: comp.color, color: comp.text }}
            >
              {comp.short}
            </span>
          </span>
          <span className="flex items-center justify-between gap-2">
            <span className="font-display text-lg font-bold uppercase leading-tight text-foreground">
              {f.venueType === 'away'
                ? `${shortTeam(f.opponent)} ${vs} Persib`
                : `Persib ${vs} ${shortTeam(f.opponent)}`}
            </span>
            {hasLogo && <TeamLogo name={f.opponent} className="size-10" />}
          </span>
          <span className="mt-auto flex items-center justify-between text-xs">
            <span className="font-display text-base font-bold tabular-nums text-brand">
              {f.status === 'finished' && score
                ? `FT ${score}`
                : f.kickoff
                  ? `${f.kickoff} WIB`
                  : translate(locale, 'common.kickoffTba')}
              {f.kickoff && !f.kickoffConfirmed && f.status !== 'finished' && (
                <span className="text-muted-foreground">*</span>
              )}
            </span>
            <span className="font-semibold uppercase tracking-wider text-muted-foreground">
              {f.venueType === 'tba' ? translate(locale, 'common.tba') : translate(locale, `common.${f.venueType}`)}
            </span>
          </span>
        </span>
      </button>
    )
  }

  const outcome = resultOutcome(f)
  return (
    <button
      type="button"
      onClick={() => onSelect(f)}
      aria-label={ariaLabel(f, locale)}
      className="flex min-w-0 w-full items-stretch overflow-hidden rounded-md border border-border bg-card text-left transition hover:border-persib-blue-secondary/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="w-1.5 shrink-0" style={{ backgroundColor: comp.color }} />
      <span className="flex w-16 shrink-0 flex-col justify-center border-r border-border px-2 py-2 sm:w-24 sm:px-3">
        <span className="text-[11px] font-semibold uppercase text-muted-foreground">
          {formatShortDate(f.date, locale).split(' ')[0]}
        </span>
        <span className="font-display text-lg font-bold leading-none text-brand">
          {formatShortDate(f.date, locale).split(' ').slice(1).join(' ') || translate(locale, 'common.tba')}
        </span>
      </span>
      {hasLogo && (
        <span className="flex shrink-0 items-center pl-2 sm:pl-3">
          <TeamLogo name={f.opponent} className="size-8 sm:size-9" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-2 py-2 sm:px-3">
        <span
          className="break-words text-[10px] font-semibold uppercase tracking-wider sm:text-[11px]"
          style={{
            color:
              comp.id === 'ACC'
                ? 'var(--comp-acc-ink)'
                : comp.id === 'PI'
                  ? 'var(--comp-pi-ink)'
                  : comp.color,
          }}
        >
          {comp.name} · {f.round}
        </span>
        <span className="truncate font-display text-base font-bold uppercase text-foreground sm:text-lg">
          {f.venueType === 'away'
            ? `${f.opponent} ${scoreline(f) ?? vs} Persib`
            : `Persib ${scoreline(f) ?? vs} ${f.opponent}`}
        </span>
        <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          <MapPin className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{venueLabel(f, locale)}</span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end justify-center gap-1 px-2 py-2 sm:px-3">
        {f.status === 'finished' && outcome ? (
          <span
            className={cn(
              'flex size-7 items-center justify-center rounded font-display text-sm font-bold text-white',
              outcome === 'W' && 'bg-emerald-600',
              outcome === 'D' && 'bg-amber-500',
              outcome === 'L' && 'bg-red-600',
            )}
          >
            {resultLetter(locale, outcome)}
          </span>
        ) : (
          <span className="font-display text-lg font-bold tabular-nums text-brand">
            {f.kickoff ?? translate(locale, 'common.tba')}
            {f.kickoff && !f.kickoffConfirmed && <span className="text-muted-foreground">*</span>}
          </span>
        )}
        <span
          className={cn(
            'text-[10px] font-semibold uppercase tracking-wider text-muted-foreground',
            (isLive(f) || isAwaitingResult(f)) && 'text-amber-700 dark:text-amber-300',
          )}
        >
          {statusLabel(f, new Date(), locale)}
        </span>
      </span>
    </button>
  )
}
