'use client'

import { useEffect, useState } from 'react'
import { BarChart3, BadgeCheck, CalendarPlus, Check, ExternalLink, Play, RefreshCw, Share2 } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { HighlightVideoDialog } from '@/components/highlight-video-dialog'
import { MatchNotes } from '@/components/match-notes'
import { MatchStatisticsModal } from '@/components/match-statistics-modal'
import { TeamCrest } from '@/components/team-crest'
import { prefetchStatistics } from '@/hooks/use-match-statistics'
import { COMPETITION_MAP } from '@/lib/competitions'
import { supportsStatistics } from '@/lib/statistics/registry'
import {
  formatLongDate,
  homeAway,
  isAwaitingResult,
  isLive,
  scoreline,
  venueLabel,
} from '@/lib/fixtures'
import { exportICS, shareText } from '@/lib/export'
import { localizeKnownText, translate } from '@/lib/i18n'
import type { PublicHighlight } from '@/lib/highlights/types'
import type { Fixture } from '@/lib/types'
import { cn } from '@/lib/utils'

export function MatchDetailsModal({
  fixture,
  onOpenChange,
  onRefreshScores,
  isRefreshing,
  highlight,
}: {
  fixture: Fixture | null
  onOpenChange: (open: boolean) => void
  onRefreshScores: () => void
  isRefreshing: boolean
  highlight?: PublicHighlight | null
}) {
  const { locale } = useLanguage()
  const [copied, setCopied] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [videoOpen, setVideoOpen] = useState(false)
  const [canHover, setCanHover] = useState(true)
  const f = fixture

  // The statistics button and its prefetch share one eligibility check so the
  // rules (finished match, supported competition) never drift apart.
  const showStats = !!f && f.status === 'finished' && supportsStatistics(f.competition)
  // The API only sends published, validated entries; the extra check keeps the
  // button hidden even if a malformed payload reaches the browser.
  const showHighlight =
    !!highlight &&
    highlight.status === 'published' &&
    !!highlight.videoId &&
    !!highlight.embedUrl

  useEffect(() => {
    setStatsOpen(false)
    setVideoOpen(false)
  }, [f?.id])

  // Touch devices cannot hover, so warm the cache shortly after the details
  // modal opens — but only for a match that actually exposes statistics.
  useEffect(() => {
    if (!f || !showStats || canHover || statsOpen) return
    const id = f.id
    const timer = setTimeout(() => prefetchStatistics(id), 450)
    return () => clearTimeout(timer)
  }, [f, showStats, canHover, statsOpen])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    setCanHover(window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  }, [])

  function handleOpenChange(next: boolean) {
    if (!next) {
      setStatsOpen(false)
      setVideoOpen(false)
    }
    onOpenChange(next)
  }

  async function handleShare() {
    if (!f) return
    const text = shareText(f, locale)
    if (navigator.share) {
      try {
        await navigator.share({
          title: translate(locale, 'match.shareTitle'),
          text,
          url: window.location.href,
        })
        return
      } catch {
        // fall through to clipboard when the share sheet is dismissed or unavailable
      }
    }
    await navigator.clipboard.writeText(`${text}\n${window.location.href}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <Dialog open={!!f} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-0 sm:max-w-lg">
        {f && (() => {
          const comp = COMPETITION_MAP[f.competition]
          const { home, away } = homeAway(f)
          const score = scoreline(f)
          const pending = isLive(f) || isAwaitingResult(f)
          return (
            <>
              <div className="px-5 pb-5 pt-4" style={{ backgroundColor: comp.color, color: comp.text }}>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-85">
                  {comp.name}
                </p>
                <DialogTitle className="mt-0.5 font-display text-xl font-bold uppercase leading-tight">
                  {home} {translate(locale, 'common.vs')} {away}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {translate(locale, 'match.matchDetails', { round: localizeKnownText(locale, f.round) })}
                </DialogDescription>
                <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="flex flex-col items-center gap-2 text-center">
                    <TeamCrest name={home} />
                    <span className="text-xs font-semibold uppercase">{home}</span>
                  </div>
                  <div className="text-center">
                    <div className="font-display text-4xl font-bold tabular-nums">
                      {score ?? translate(locale, 'common.vs').toUpperCase()}
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-widest opacity-85">
                      {f.status === 'finished'
                        ? translate(locale, 'common.fullTime')
                        : isLive(f)
                          ? translate(locale, 'common.inProgress')
                          : isAwaitingResult(f)
                            ? translate(locale, 'common.awaitingResult')
                            : f.kickoff
                              ? `${f.kickoff} WIB`
                              : translate(locale, 'match.koTba')}
                    </div>
                  </div>
                  <div className="flex flex-col items-center gap-2 text-center">
                    <TeamCrest name={away} />
                    <span className="text-xs font-semibold uppercase">{away}</span>
                  </div>
                </div>
              </div>

              <section className="border-t border-border px-5 py-3">
                <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {translate(locale, 'match.matchInformation')}
                </h4>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                  <div className="min-w-0">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {translate(locale, 'common.date')}
                    </dt>
                    <dd className="mt-0.5 break-words text-foreground">
                      {f.dateWindow
                        ? `${formatLongDate(f.date, locale)} (${translate(locale, 'match.window', { value: f.dateWindow })})`
                        : formatLongDate(f.date, locale)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {translate(locale, 'match.kickoff')}
                    </dt>
                    <dd className="mt-0.5 break-words text-foreground">
                      {f.kickoff
                        ? `${f.kickoff} WIB (UTC+7)${f.kickoffConfirmed ? '' : ` · ${translate(locale, 'common.provisional').toLowerCase()}`}`
                        : translate(locale, 'match.toBeAnnounced')}
                    </dd>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {translate(locale, 'common.competition')}
                    </dt>
                    <dd className="mt-0.5 break-words text-foreground">
                      {comp.name} · {localizeKnownText(locale, f.round)}
                    </dd>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {translate(locale, 'common.stadium')}
                    </dt>
                    <dd className="mt-0.5 break-words text-foreground">{venueLabel(f, locale)}</dd>
                  </div>
                </dl>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border/70 pt-2 text-xs text-muted-foreground">
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider">
                      {translate(locale, 'common.source')}
                    </span>
                    <a
                      href={f.source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-w-0 items-center gap-1 font-medium text-info underline-offset-2 hover:underline"
                    >
                      <span className="truncate">{f.source.name}</span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden />
                    </a>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <BadgeCheck className="size-3.5 text-persib-green" aria-hidden />
                    {translate(locale, 'common.verified')} {formatLongDate(f.verifiedAt, locale)}
                  </span>
                </div>
              </section>

              <MatchNotes fixture={f} locale={locale} />

              {(showHighlight || showStats) && (
                <div className="flex flex-col gap-2 border-t border-border px-5 py-3">
                  {showHighlight && (
                    <Button
                      variant="info"
                      className="h-10 w-full"
                      onClick={() => setVideoOpen(true)}
                    >
                      <Play aria-hidden />
                      {translate(locale, 'highlights.watchHighlights')}
                    </Button>
                  )}
                  {showStats && (
                    <Button
                      variant="info"
                      className="h-10 w-full"
                      onClick={() => setStatsOpen(true)}
                      onPointerEnter={() => prefetchStatistics(f.id)}
                      onFocus={() => prefetchStatistics(f.id)}
                    >
                      <BarChart3 aria-hidden />
                      {translate(locale, 'stats.title')}
                    </Button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2 border-t border-border bg-muted/50 px-5 py-3">
                {f.date && (
                  <Button variant="outline" size="sm" onClick={() => exportICS([f], `persib-${f.id}.ics`, locale)}>
                    <CalendarPlus aria-hidden /> {translate(locale, 'match.addToCalendar')}
                  </Button>
                )}
                {pending && (
                  <Button variant="outline" size="sm" onClick={onRefreshScores} disabled={isRefreshing}>
                    <RefreshCw aria-hidden className={cn(isRefreshing && 'animate-spin')} />
                    {isRefreshing ? translate(locale, 'match.checking') : translate(locale, 'match.refreshScore')}
                  </Button>
                )}
                <Button size="sm" onClick={handleShare}>
                  {copied ? <Check aria-hidden /> : <Share2 aria-hidden />}
                  {copied ? translate(locale, 'match.copied') : translate(locale, 'match.shareMatch')}
                </Button>
              </div>
            </>
          )
        })()}
      </DialogContent>
    </Dialog>
    <MatchStatisticsModal fixture={f} open={statsOpen} onOpenChange={setStatsOpen} />
    <HighlightVideoDialog highlight={highlight ?? null} open={videoOpen} onOpenChange={setVideoOpen} />
    </>
  )
}
