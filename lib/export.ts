import { COMPETITION_MAP } from './competitions'
import { homeAway, kickoffDate, scoreline, statusLabel, venueLabel } from './fixtures'
import { localizeKnownText, translate, type Locale } from './i18n'
import type { Fixture } from './types'

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const csvCell = (v: string | number | null | undefined) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function exportCSV(fixtures: Fixture[], locale: Locale = 'en') {
  const label = (key: string) => translate(locale, `export.${key}`)
  const header = [
    label('date'), label('kickoffWib'), label('competition'), label('round'),
    label('home'), label('away'), label('venue'), label('status'),
    label('score'), label('kickoffConfirmed'), label('source'), label('sourceUrl'),
    label('verified'),
  ]
  const rows = fixtures.map((f) => {
    const { home, away } = homeAway(f)
    return [
      f.date ?? translate(locale, 'common.tba'),
      f.kickoff ?? translate(locale, 'common.tba'),
      COMPETITION_MAP[f.competition].name,
      localizeKnownText(locale, f.round),
      home,
      away,
      venueLabel(f, locale),
      statusLabel(f, new Date(), locale),
      scoreline(f) ?? '',
      f.kickoffConfirmed
        ? translate(locale, 'common.yes')
        : translate(locale, 'common.no'),
      f.source.name,
      f.source.url,
      f.verifiedAt,
    ].map(csvCell).join(',')
  })
  download('persib-2026-27-fixtures.csv', [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8')
}

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const icsText = (s: string) => s.replace(/[\\,;]/g, (m) => `\\${m}`).replace(/\n/g, '\\n')

export function buildICS(fixtures: Fixture[], locale: Locale = 'en') {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Persib Calendar//2026-27//EN',
    'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Persib 2026/27', 'X-WR-TIMEZONE:Asia/Jakarta',
  ]
  const vs = translate(locale, 'common.vs')
  const stamp = icsDate(new Date())
  for (const f of fixtures) {
    if (!f.date) continue
    const { home, away } = homeAway(f)
    const comp = COMPETITION_MAP[f.competition]
    const score = scoreline(f)
    lines.push('BEGIN:VEVENT', `UID:${f.id}@persib-calendar`, `DTSTAMP:${stamp}`)
    if (f.kickoff) {
      const start = kickoffDate(f)!
      const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)
      lines.push(`DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`)
    } else {
      const d = f.date.replace(/-/g, '')
      lines.push(`DTSTART;VALUE=DATE:${d}`)
    }
    lines.push(
      `SUMMARY:${icsText(`[${comp.short}] ${home} ${score ?? vs} ${away}`)}`,
      `LOCATION:${icsText(venueLabel(f, locale))}`,
      `DESCRIPTION:${icsText([
        `${comp.name} · ${localizeKnownText(locale, f.round)}`,
        translate(locale, 'export.statusLabel', {
          status: statusLabel(f, new Date(), locale),
        }),
        f.kickoff && !f.kickoffConfirmed
          ? `(${translate(locale, 'export.kickoffProvisional')})`
          : '',
        `${translate(locale, 'common.source')}: ${f.source.url}`,
      ].filter(Boolean).join('\n'))}`,
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

export function exportICS(fixtures: Fixture[], filename = 'persib-2026-27.ics', locale: Locale = 'en') {
  download(filename, buildICS(fixtures, locale), 'text/calendar;charset=utf-8')
}

export function shareText(f: Fixture, locale: Locale = 'en') {
  const { home, away } = homeAway(f)
  const comp = COMPETITION_MAP[f.competition]
  const score = scoreline(f)
  const vs = translate(locale, 'common.vs')
  return [
    `${comp.name} · ${localizeKnownText(locale, f.round)}`,
    `${home} ${score ?? vs} ${away}`,
    `${f.date ?? translate(locale, 'common.dateTba')} · ${f.kickoff ? `${f.kickoff} WIB` : translate(locale, 'common.kickoffTba')}`,
    venueLabel(f, locale),
  ].join('\n')
}
