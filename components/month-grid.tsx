'use client'

import { useLanguage } from '@/components/language-provider'
import { MatchCard } from '@/components/match-card'
import { monthLabel, monthMatrix, summarizeMonthResults } from '@/lib/fixtures'
import { resultLetter, translate } from '@/lib/i18n'
import type { Fixture } from '@/lib/types'
import { cn } from '@/lib/utils'

interface MonthGridProps {
  monthKey: string
  fixturesByDate: Map<string, Fixture[]>
  todayKey: string
  onSelect: (f: Fixture) => void
  size?: 'compact' | 'large'
  highlighted?: boolean
}

export function MonthGrid({
  monthKey,
  fixturesByDate,
  todayKey,
  onSelect,
  size = 'compact',
  highlighted,
}: MonthGridProps) {
  const { locale } = useLanguage()
  const rows = monthMatrix(monthKey)
  const large = size === 'large'
  const count = [...fixturesByDate.entries()]
    .filter(([d]) => d.startsWith(monthKey))
    .reduce((n, [, l]) => n + l.length, 0)
  const results = summarizeMonthResults(fixturesByDate, monthKey)
  const lastUsedRow = rows.reduce((last, r, i) => (r.some(Boolean) ? i : last), 0)
  const resultItems = [
    {
      code: 'W' as const,
      value: results.w,
      tone: 'text-emerald-300 dark:text-emerald-200/80',
      bg: 'bg-emerald-400/10 dark:bg-emerald-400/[0.08]',
    },
    {
      code: 'D' as const,
      value: results.d,
      tone: 'text-amber-300 dark:text-amber-200/80',
      bg: 'bg-amber-400/10 dark:bg-amber-400/[0.08]',
    },
    {
      code: 'L' as const,
      value: results.l,
      tone: 'text-red-300 dark:text-rose-200/80',
      bg: 'bg-red-400/10 dark:bg-rose-400/[0.08]',
    },
  ]

  return (
    <section
      id={`month-${monthKey}`}
      aria-label={monthLabel(monthKey, 'long', locale)}
      className={cn(
        'flex h-full flex-col scroll-mt-40 overflow-hidden rounded-md border border-persib-blue bg-card shadow-[0_1px_2px_rgba(23,27,135,0.08),0_4px_16px_-8px_rgba(23,27,135,0.25)] transition-shadow',
        highlighted && 'ring-2 ring-ring ring-offset-2 ring-offset-background',
      )}
    >
      <header className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-persib-blue px-3 py-1.5 text-white">
        <h2
          className={cn(
            'font-display font-bold uppercase tracking-wide',
            large ? 'text-2xl' : 'text-base',
          )}
        >
          {monthLabel(monthKey, 'long', locale)}
        </h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-white/70">
            {count} {translate(locale, count === 1 ? 'common.match' : 'common.matches').toLowerCase()}
          </span>
          <span
            className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider"
            aria-label={translate(locale, 'calendar.resultsAria', {
              w: results.w,
              d: results.d,
              l: results.l,
            })}
          >
            {resultItems.map((item) => (
              <span
                key={item.code}
                className={cn(
                  'inline-flex items-center rounded-sm px-1.5 py-0.5 tabular-nums',
                  item.bg,
                  item.tone,
                )}
              >
                {resultLetter(locale, item.code)} {item.value}
              </span>
            ))}
          </span>
        </div>
      </header>
      <table className="w-full flex-1 table-fixed border-collapse">
        <thead>
          <tr className="bg-persib-blue-secondary">
            {['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => (
              <th
                key={day}
                scope="col"
                className={cn(
                  'border-x border-white/15 py-0.5 text-center font-bold tracking-widest text-white',
                  large ? 'text-xs' : 'text-[9px]',
                  (day === 'sat' || day === 'sun') && 'text-white/90',
                )}
              >
                {translate(locale, `weekdays.${day}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((week, ri) => (
            <tr key={ri} className={cn(ri % 2 === 1 ? 'bg-muted/50' : 'bg-card', ri > lastUsedRow && 'opacity-70')}>
              {week.map((date, ci) => {
                const list = date ? (fixturesByDate.get(date) ?? []) : []
                const day = date ? Number(date.slice(8)) : undefined
                const isToday = date === todayKey
                return (
                  <td
                    key={ci}
                    className={cn(
                      'relative border border-border p-0 align-top',
                      large ? 'h-24 sm:h-28' : 'h-[58px] sm:h-[66px]',
                    )}
                  >
                    {date && list.length === 0 && (
                      <span
                        className={cn(
                          'absolute left-1 top-0.5 tabular-nums',
                          large ? 'text-xs' : 'text-[9px]',
                          isToday
                            ? 'flex size-4 items-center justify-center rounded-full bg-persib-yellow font-bold text-persib-blue'
                            : 'text-muted-foreground',
                        )}
                      >
                        {day}
                        {isToday && <span className="sr-only">{translate(locale, 'calendar.todaySr')}</span>}
                      </span>
                    )}
                    {list.length === 1 && (
                      <MatchCard
                        fixture={list[0]}
                        onSelect={onSelect}
                        variant={large ? 'cell-large' : 'cell'}
                        day={day}
                        isToday={isToday}
                      />
                    )}
                    {list.length > 1 && (
                      <div className="flex h-full flex-col gap-px p-px">
                        <span className="px-0.5 text-[9px] leading-none text-muted-foreground">{day}</span>
                        {list.map((f) => (
                          <MatchCard key={f.id} fixture={f} onSelect={onSelect} variant="cell-mini" />
                        ))}
                      </div>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
