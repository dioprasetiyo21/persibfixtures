import { MonthGrid } from '@/components/month-grid'
import type { Fixture } from '@/lib/types'
import { cn } from '@/lib/utils'

interface CalendarProps {
  months: string[]
  fixtures: Fixture[]
  todayKey: string
  focusMonth: string
  mode: 'season' | 'month'
  onSelect: (f: Fixture) => void
  leading?: React.ReactNode
}

export function Calendar({
  months,
  fixtures,
  todayKey,
  focusMonth,
  mode,
  onSelect,
  leading,
}: CalendarProps) {
  const byDate = new Map<string, Fixture[]>()
  for (const f of fixtures) {
    if (!f.date) continue
    byDate.set(f.date, [...(byDate.get(f.date) ?? []), f])
  }

  const visibleMonths = mode === 'month' ? [focusMonth] : months

  return (
    <div
      className={cn(
        'print-grid -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 md:grid md:snap-none md:gap-5 md:overflow-visible md:px-0',
        mode === 'season' && 'md:mx-0 md:auto-rows-fr md:grid-cols-2 xl:grid-cols-3',
        mode === 'month' && 'md:mx-auto md:max-w-[680px] md:grid-cols-1',
      )}
    >
      {mode === 'season' && leading && (
        // No `h-full` here: on the mobile flex carousel a percentage height
        // stops the flex items from stretching to the tallest card, so each
        // month kept its own intrinsic height. Letting align-items stretch
        // (the default) makes every card match the tallest month; on the md
        // grid the same stretch keeps the existing desktop sizing.
        <div className="min-w-0 w-[calc(100vw-2rem)] shrink-0 snap-center md:w-auto">
          {leading}
        </div>
      )}
      {visibleMonths.map((m) => (
        <div
          key={m}
          className="min-w-0 w-[calc(100vw-2rem)] shrink-0 snap-center md:w-auto"
        >
          <MonthGrid
            monthKey={m}
            fixturesByDate={byDate}
            todayKey={todayKey}
            onSelect={onSelect}
            highlighted={m === focusMonth}
          />
        </div>
      ))}
    </div>
  )
}
