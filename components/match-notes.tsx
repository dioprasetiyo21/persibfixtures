import { ChevronDown, Goal, Trophy } from 'lucide-react'
import { localizeKnownText, translate, type Locale } from '@/lib/i18n'
import { parseMatchNotes } from '@/lib/match-notes'
import type { Fixture } from '@/lib/types'
import { cn } from '@/lib/utils'

function GoalBadge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded bg-info/10 px-1 py-0.5 text-[9px] font-bold leading-none tracking-wide text-info ring-1 ring-info-border">
      {children}
    </span>
  )
}

/** English is the source language, so only ID/SU run through the phrase table. */
function displayNoteText(locale: Locale, text: string): string {
  return locale === 'en' ? text : localizeKnownText(locale, text)
}

/**
 * Structured presentation for the free-text notes. Goals, achievements and
 * general notes are rendered independently, and anything the parser does not
 * recognise stays visible in the MATCH NOTES fallback.
 */
export function MatchNotes({ fixture, locale }: { fixture: Fixture; locale: Locale }) {
  const parsed = parseMatchNotes(fixture.notes, fixture)
  const hasContent =
    parsed.goals.length > 0 || parsed.achievements.length > 0 || parsed.general.length > 0
  if (!hasContent) return null

  return (
    <div className="space-y-2 border-t border-border px-5 py-3" data-match-notes>
      {parsed.goals.length > 0 && (
        <section
          aria-label={translate(locale, 'match.goalScorers')}
          className="overflow-hidden rounded-lg border border-info-border bg-info-surface"
        >
          <header className="flex items-center justify-between gap-2 px-3 py-2">
            <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-info">
              <Goal aria-hidden className="size-4" />
              {translate(locale, 'match.goalScorers')}
            </h4>
            {parsed.goalCount !== null && (
              <span className="rounded-full bg-background/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-info ring-1 ring-info-border">
                {translate(
                  locale,
                  parsed.goalCount === 1 ? 'match.goalCountOne' : 'match.goalCount',
                  { count: parsed.goalCount },
                )}
              </span>
            )}
          </header>
          <ol className="divide-y divide-info-border/60 border-t border-info-border/60">
            {parsed.goals.map((goal, index) => (
              <li
                key={`${goal.minute}-${goal.playerName}-${index}`}
                className="grid grid-cols-[2.9rem_minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5"
              >
                <span className="rounded-full bg-background/70 py-0.5 text-center text-[11px] font-bold tabular-nums text-info ring-1 ring-info-border/70">
                  {goal.minute}
                </span>
                <span className="min-w-0">
                  <span className="block break-words text-xs font-semibold leading-snug text-foreground">
                    {goal.playerName}
                  </span>
                  <span
                    className={cn(
                      'block break-words text-[10px] font-semibold uppercase leading-tight tracking-wide',
                      goal.team === 'persib' ? 'text-info' : 'text-muted-foreground',
                    )}
                  >
                    {goal.teamLabel}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  {goal.penalty && (
                    <GoalBadge>{translate(locale, 'match.penaltyShort')}</GoalBadge>
                  )}
                  {goal.ownGoal && (
                    <GoalBadge>{translate(locale, 'match.ownGoalShort')}</GoalBadge>
                  )}
                  <Goal
                    aria-hidden
                    className={cn(
                      'size-3.5',
                      goal.team === 'persib' ? 'text-info' : 'text-muted-foreground',
                    )}
                  />
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {parsed.achievements.map((achievement, index) => (
        <div
          key={`${achievement.text}-${index}`}
          className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-info-border bg-info-surface px-2.5 py-1.5"
        >
          <Trophy aria-hidden className="size-3.5 shrink-0 text-sunda-gold" />
          {achievement.group && (
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-info">
              {translate(locale, 'match.groupLabel', { value: achievement.group })}
            </span>
          )}
          <span className="min-w-0 flex-1 break-words text-xs font-semibold leading-snug text-foreground">
            {displayNoteText(locale, achievement.text)}
          </span>
          {achievement.badge === 'qualified' && (
            <span className="shrink-0 rounded-full bg-sunda-green px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
              {translate(locale, 'match.qualified')}
            </span>
          )}
        </div>
      ))}

      {parsed.general.length > 0 && (
        <details className="group rounded-md border border-border/70 bg-muted/30">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground [&::-webkit-details-marker]:hidden">
            {translate(locale, 'match.moreMatchNotes')}
            <ChevronDown
              aria-hidden
              className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
            />
          </summary>
          <p className="break-words border-t border-border/60 px-3 py-2 text-sm leading-relaxed text-foreground">
            {displayNoteText(locale, parsed.general.join(' '))}
          </p>
        </details>
      )}
    </div>
  )
}
