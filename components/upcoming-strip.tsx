'use client'

import { useLanguage } from '@/components/language-provider'
import { MatchCard } from '@/components/match-card'
import { translate } from '@/lib/i18n'
import type { Fixture } from '@/lib/types'

export function UpcomingStrip({ fixtures, onSelect }: { fixtures: Fixture[]; onSelect: (f: Fixture) => void }) {
  const { locale } = useLanguage()
  if (fixtures.length === 0) return null
  return (
    <section aria-label={translate(locale, 'nav.nextFiveFixtures')} className="no-print">
      <div className="mb-2 flex items-end justify-between">
        <h2 className="font-display text-xl font-bold uppercase tracking-wide text-brand">
          {translate(locale, 'nav.nextFiveFixtures')}
        </h2>
        <span className="text-xs text-muted-foreground">{translate(locale, 'common.allTimesWib')}</span>
      </div>
      <ol className="-mx-4 flex min-w-0 snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-5">
        {fixtures.map((f) => (
          <li key={f.id} className="w-[calc(100vw-2rem)] max-w-none shrink-0 snap-start sm:w-auto sm:max-w-none">
            <MatchCard fixture={f} onSelect={onSelect} variant="tile" />
          </li>
        ))}
      </ol>
    </section>
  )
}
