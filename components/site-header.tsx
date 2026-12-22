'use client'

import Image from 'next/image'
import { CalendarClock, Clock, MapPin, RefreshCw } from 'lucide-react'
import { LanguageToggle } from '@/components/language-toggle'
import { SundaFlagStrip, SundaMotif } from '@/components/sunda-motif'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { COMPETITION_MAP } from '@/lib/competitions'
import { formatLongDate, shortTeam, venueLabel } from '@/lib/fixtures'
import { translate } from '@/lib/i18n'
import { useLanguage } from '@/components/language-provider'
import type { Fixture, SeasonMeta } from '@/lib/types'

export function SiteHeader({
  meta,
  next,
  onSelect,
  lastCheckedAt,
  busyKind,
  onRefreshSchedule,
  onRefreshScores,
}: {
  meta?: SeasonMeta
  next: Fixture | null
  onSelect: (f: Fixture) => void
  lastCheckedAt?: string
  busyKind: 'schedule' | 'scores' | null
  onRefreshSchedule: () => void
  onRefreshScores: () => void
}) {
  const { locale } = useLanguage()
  const updated = lastCheckedAt
    ? new Date(lastCheckedAt).toLocaleString(locale === 'id' ? 'id-ID' : locale === 'su' ? 'id-ID' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
      })
    : '—'
  const comp = next ? COMPETITION_MAP[next.competition] : null

  return (
    <header className="relative overflow-hidden bg-persib-blue text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07] [background:repeating-linear-gradient(115deg,#fff_0_2px,transparent_2px_28px)]"
      />
      <SundaMotif className="absolute -right-10 -top-8 h-44 w-72 text-white opacity-20 sm:h-52 sm:w-80 lg:right-0 lg:opacity-25" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 flex h-1">
        <span className="flex-1 bg-sunda-green/80" />
        <span className="flex-1 bg-sunda-gold/80" />
        <span className="flex-1 bg-sunda-blue/80" />
      </div>
      <div className="relative mx-auto flex max-w-[1600px] flex-col gap-6 px-4 py-6 md:px-6 lg:flex-row lg:items-center lg:justify-between lg:py-8">
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="flex size-20 shrink-0 items-center justify-center rounded-full bg-white p-2 shadow-lg ring-4 ring-white/15 sm:size-24">
            <Image
              src="/logos/persib.png"
              alt={translate(locale, 'app.crestAlt')}
              width={96}
              height={96}
              priority
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <SundaFlagStrip className="h-1.5 w-10" />
              <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-persib-yellow">
                {translate(locale, 'app.season')} {meta?.season ?? '2026/2027'}
              </p>
            </div>
            <h1 className="font-display text-4xl font-extrabold leading-none tracking-tight sm:text-5xl">
              PERSIB CALENDAR
            </h1>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-white/75 sm:text-sm">
              {translate(locale, 'app.seasonSubtitle')}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/70">
              <p className="flex items-center gap-1.5" aria-live="polite">
                <Clock className="size-3" aria-hidden />
                {translate(locale, 'app.lastChecked')} {updated} WIB
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRefreshSchedule}
                disabled={!!busyKind}
                className="h-7 gap-1.5 rounded-full px-2 text-xs text-white hover:bg-white/10 hover:text-white"
                aria-label={translate(locale, 'toolbar.refreshScheduleAria')}
              >
                <CalendarClock aria-hidden className={cn('size-3', busyKind === 'schedule' && 'animate-pulse')} />
                {busyKind === 'schedule'
                  ? translate(locale, 'app.checkingSchedule')
                  : translate(locale, 'app.refreshSchedule')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRefreshScores}
                disabled={!!busyKind}
                className="h-7 gap-1.5 rounded-full px-2 text-xs text-white hover:bg-white/10 hover:text-white"
                aria-label={translate(locale, 'toolbar.refreshScoresAria')}
              >
                <RefreshCw aria-hidden className={cn('size-3', busyKind === 'scores' && 'animate-spin')} />
                {busyKind === 'scores'
                  ? translate(locale, 'app.checkingScores')
                  : translate(locale, 'app.refreshScores')}
              </Button>
            </div>
          </div>
        </div>

        <div className="flex w-full flex-col gap-3 lg:w-auto lg:items-end">
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <LanguageToggle />
            <ThemeToggle />
          </div>
          {next && comp && (
            <button
              type="button"
              onClick={() => onSelect(next)}
              className="no-print group flex w-full items-stretch overflow-hidden rounded-xl bg-card text-left text-card-foreground shadow-lg transition hover:-translate-y-0.5 lg:w-[440px]"
            >
              <span className="w-2 shrink-0" style={{ backgroundColor: comp.color }} />
              <span className="flex flex-1 flex-col gap-1.5 p-4">
                <span className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.18em]">
                  <span className="text-[#C8102E] dark:text-[#FF8095]">{translate(locale, 'app.nextMatch')}</span>
                  <span className="text-muted-foreground">{comp.name}</span>
                </span>
                <span className="font-display text-2xl font-bold uppercase leading-tight text-brand">
                  {next.venueType === 'away'
                    ? `${shortTeam(next.opponent)} ${translate(locale, 'common.vs')} Persib`
                    : `Persib ${translate(locale, 'common.vs')} ${shortTeam(next.opponent)}`}
                </span>
                <span className="text-sm font-medium text-foreground">
                  {formatLongDate(next.date, locale)} ·{' '}
                  {next.kickoff
                    ? `${next.kickoff} WIB`
                    : translate(locale, 'common.kickoffTba')}
                </span>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3" aria-hidden /> {venueLabel(next, locale)}
                </span>
              </span>
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
