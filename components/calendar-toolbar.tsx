'use client'

import {
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { monthLabel } from '@/lib/fixtures'
import { translate } from '@/lib/i18n'
import type { ViewMode } from '@/lib/types'
import { cn } from '@/lib/utils'

interface CalendarToolbarProps {
  view: ViewMode
  onViewChange: (v: ViewMode) => void
  months: string[]
  focusMonth: string
  onMonthChange: (m: string) => void
  onToday: () => void
  query: string
  onQueryChange: (q: string) => void
  onPrint: () => void
  onCSV: () => void
  onICS: () => void
  onRefreshSchedule: () => void
  onRefreshScores: () => void
  busyKind: 'schedule' | 'scores' | null
  pendingCount: number
}

export function CalendarToolbar(p: CalendarToolbarProps) {
  const { locale } = useLanguage()
  const idx = p.months.indexOf(p.focusMonth)
  const navDisabled = p.view === 'upcoming' || p.view === 'completed'
  const views: { id: ViewMode; label: string }[] = [
    { id: 'season', label: translate(locale, 'nav.fullSeason') },
    { id: 'month', label: translate(locale, 'nav.month') },
    { id: 'upcoming', label: translate(locale, 'nav.upcoming') },
    { id: 'completed', label: translate(locale, 'nav.results') },
  ]
  const items = p.months.map((m) => ({ value: m, label: monthLabel(m, 'long', locale) }))
  const refreshSchedule = translate(locale, 'toolbar.refreshSchedule')
  const refreshScores = translate(locale, 'toolbar.refreshScores')
  const checking = translate(locale, 'toolbar.checking')

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label={translate(locale, 'nav.display')} className="flex rounded-md border border-border bg-card p-0.5">
          {views.map((v) => (
            <button
              key={v.id}
              role="tab"
              type="button"
              aria-selected={p.view === v.id}
              onClick={() => p.onViewChange(v.id)}
              className={cn(
                'rounded px-2.5 py-1 text-xs font-semibold transition sm:px-3',
                p.view === v.id ? 'bg-persib-blue text-white' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {v.label}
            </button>
          ))}
        </div>

        <div className={cn('flex items-center gap-1', navDisabled && 'pointer-events-none opacity-40')}>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={translate(locale, 'nav.previousMonth')}
            disabled={idx <= 0}
            onClick={() => p.onMonthChange(p.months[idx - 1])}
          >
            <ChevronLeft />
          </Button>
          <Select items={items} value={p.focusMonth} onValueChange={(v) => v && p.onMonthChange(v as string)}>
            <SelectTrigger size="sm" className="w-40 bg-card font-semibold" aria-label={translate(locale, 'nav.jumpToMonth')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((i) => (
                <SelectItem key={i.value} value={i.value}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={translate(locale, 'nav.nextMonth')}
            disabled={idx >= p.months.length - 1}
            onClick={() => p.onMonthChange(p.months[idx + 1])}
          >
            <ChevronRight />
          </Button>
          <Button variant="outline" size="sm" onClick={p.onToday}>
            <CalendarDays aria-hidden /> {translate(locale, 'common.today')}
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1 lg:w-72 lg:flex-none">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={p.query}
            onChange={(e) => p.onQueryChange(e.target.value)}
            placeholder={translate(locale, 'toolbar.searchPlaceholder')}
            aria-label={translate(locale, 'toolbar.searchMatches')}
            className="h-8 bg-card pl-8 pr-8"
          />
          {p.query && (
            <button
              type="button"
              aria-label={translate(locale, 'toolbar.clearSearch')}
              onClick={() => p.onQueryChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={p.onRefreshSchedule}
          disabled={!!p.busyKind}
          className="bg-card"
          aria-label={translate(locale, 'toolbar.refreshScheduleAria')}
        >
          <CalendarClock aria-hidden className={cn(p.busyKind === 'schedule' && 'animate-pulse')} />
          <span className="hidden sm:inline">{p.busyKind === 'schedule' ? checking : refreshSchedule}</span>
          <span className="sr-only sm:hidden">{refreshSchedule}</span>
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={p.onRefreshScores}
          disabled={!!p.busyKind}
          className="bg-card"
          aria-label={translate(locale, 'toolbar.refreshScoresAria')}
        >
          <RefreshCw aria-hidden className={cn(p.busyKind === 'scores' && 'animate-spin')} />
          <span className="hidden sm:inline">{p.busyKind === 'scores' ? checking : refreshScores}</span>
          <span className="sr-only sm:hidden">{refreshScores}</span>
          {p.pendingCount > 0 && !p.busyKind && (
            <span
              className="flex min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold leading-4 text-white"
              title={translate(locale, 'toolbar.pendingTooltip', {
                count: p.pendingCount,
                noun: translate(locale, p.pendingCount === 1 ? 'common.match' : 'common.matches').toLowerCase(),
              })}
            >
              {p.pendingCount}
            </span>
          )}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="sm" />}>
            <Download aria-hidden /> {translate(locale, 'toolbar.export')}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={p.onPrint}>
              <Printer aria-hidden /> {translate(locale, 'toolbar.printCalendar')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={p.onPrint}>
              <FileDown aria-hidden /> {translate(locale, 'toolbar.saveAsPdf')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={p.onCSV}>
              <FileSpreadsheet aria-hidden /> {translate(locale, 'toolbar.exportCsv')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={p.onICS}>
              <CalendarDays aria-hidden /> {translate(locale, 'toolbar.downloadIcs')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
