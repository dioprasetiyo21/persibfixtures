'use client'

import { Countdown } from '@/components/countdown'
import { useLanguage } from '@/components/language-provider'
import { kickoffDate } from '@/lib/fixtures'
import { resultLetter, translate } from '@/lib/i18n'
import type { Fixture } from '@/lib/types'

interface DashboardStatsProps {
  total: number
  upcoming: number
  completed: number
  competitions: number
  record: { w: number; d: number; l: number }
  next: Fixture | null
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col justify-between gap-1 rounded-lg border border-border bg-card px-4 py-3 shadow-sm">
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
      <span className="font-display text-3xl font-bold leading-none text-brand tabular-nums">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

export function DashboardStats({ total, upcoming, completed, competitions, record, next }: DashboardStatsProps) {
  const { locale } = useLanguage()
  const hint = [
    `${resultLetter(locale, 'W')}${record.w}`,
    `${resultLetter(locale, 'D')}${record.d}`,
    `${resultLetter(locale, 'L')}${record.l}`,
  ].join(' · ')

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
      <Stat
        label={translate(locale, 'dashboard.totalMatches')}
        value={total}
        hint={translate(locale, 'dashboard.inclProvisional')}
      />
      <Stat
        label={translate(locale, 'dashboard.upcoming')}
        value={upcoming}
        hint={translate(locale, 'dashboard.scheduledAndTba')}
      />
      <Stat label={translate(locale, 'dashboard.completed')} value={completed} hint={hint} />
      <Stat
        label={translate(locale, 'dashboard.competitions')}
        value={competitions}
        hint={translate(locale, 'dashboard.activeThisSeason')}
      />
      <div className="col-span-2 flex flex-col justify-between gap-1 rounded-lg bg-persib-blue px-4 py-3 text-white shadow-sm ring-1 ring-inset ring-white/10 md:col-span-2 lg:col-span-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">
          {translate(locale, 'dashboard.nextMatchIn')}
        </span>
        <Countdown target={next ? kickoffDate(next) : null} />
        <span className="truncate text-xs text-white/70">
          {next
            ? `${translate(locale, 'common.vs')} ${next.opponent}${next.kickoff ? '' : ` · ${translate(locale, 'common.kickoffTba')}`}`
            : translate(locale, 'common.noUpcomingMatch')}
        </span>
      </div>
    </div>
  )
}
