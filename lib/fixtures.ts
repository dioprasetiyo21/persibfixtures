import { COMPETITION_MAP } from './competitions'
import { t, type Locale } from './i18n'
import type { CompetitionId, Fixture } from './types'

export const TZ = 'Asia/Jakarta'
export const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']

export function kickoffDate(f: Fixture): Date | null {
  if (!f.date) return null
  return new Date(`${f.date}T${f.kickoff ?? '00:00'}:00+07:00`)
}

export function todayKeyWIB(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now)
}

export function monthKey(date: string) {
  return date.slice(0, 7)
}

export function seasonMonths(start: string, end: string): string[] {
  const [sy, sm] = start.split('-').map(Number)
  const [ey, em] = end.split('-').map(Number)
  const months: string[] = []
  let y = sy
  let m = sm
  while (y < ey || (y === ey && m <= em)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`)
    m++
    if (m > 12) {
      m = 1
      y++
    }
  }
  return months
}

const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
] as const
const MONTH_SHORT = [
  'jan', 'feb', 'mar', 'apr', 'mayShort', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
] as const

export function monthLabel(
  key: string,
  style: 'long' | 'short' = 'long',
  locale: Locale = 'en',
) {
  const [year, month] = key.split('-').map(Number)
  if (!year || !month || month < 1 || month > 12) return key
  const nameKey = style === 'long' ? MONTH_NAMES[month - 1] : MONTH_SHORT[month - 1]
  return `${t(locale, `months.${nameKey}`)} ${year}`
}

/** Stable WEEKDAYS keys mapped to the active UI language. */
export function weekdayLabels(locale: Locale = 'en'): string[] {
  return WEEKDAYS.map((day) => t(locale, `weekdays.${day.toLowerCase()}`))
}

/** Monday-first grid of ISO date strings (null = padding cell), always 6 rows. */
export function monthMatrix(key: string): (string | null)[][] {
  const [y, m] = key.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1, 1))
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const offset = (first.getUTCDay() + 6) % 7
  const cells: (string | null)[] = Array(offset).fill(null)
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${key}-${String(d).padStart(2, '0')}`)
  }
  while (cells.length < 42) cells.push(null)
  const rows: (string | null)[][] = []
  for (let i = 0; i < 42; i += 7) rows.push(cells.slice(i, i + 7))
  return rows
}

export function isCompleted(f: Fixture) {
  return f.status === 'finished'
}

/** A result is usable only for a finished match with a real non-negative integer score. */
export function hasValidScore(f: Fixture): boolean {
  if (f.status !== 'finished' || !f.score) return false
  const { persib, opponent } = f.score
  return (
    Number.isInteger(persib) &&
    Number.isInteger(opponent) &&
    persib >= 0 &&
    opponent >= 0
  )
}

export interface ResultCounts {
  w: number
  d: number
  l: number
  finished: number
}

/**
 * Single source of truth for W/D/L. `finished` counts only fixtures that pass
 * `hasValidScore`, so w + d + l === finished by construction.
 */
export function resultCounts(fixtures: Fixture[]): ResultCounts {
  const counts: ResultCounts = { w: 0, d: 0, l: 0, finished: 0 }
  for (const f of fixtures) {
    if (!hasValidScore(f)) continue
    counts.finished++
    const outcome = resultOutcome(f)
    if (outcome === 'W') counts.w++
    else if (outcome === 'D') counts.d++
    else if (outcome === 'L') counts.l++
  }
  return counts
}

/** Uses the same date-prefix grouping as MonthGrid, so totals cannot drift. */
export function summarizeMonthResults(
  fixturesByDate: Map<string, Fixture[]>,
  month: string,
): ResultCounts {
  const monthFixtures: Fixture[] = []
  for (const [date, fixtures] of fixturesByDate) {
    if (date.startsWith(month)) monthFixtures.push(...fixtures)
  }
  return resultCounts(monthFixtures)
}

const MATCH_WINDOW_MS = 2.25 * 60 * 60 * 1000
const POLL_WINDOW_MS = 8 * 60 * 60 * 1000

function isOpenMatch(f: Fixture) {
  return (f.status === 'scheduled' || f.status === 'tentative') && !f.score && !!f.date
}

/** Kickoff has passed and the match is probably still being played. */
export function isLive(f: Fixture, now = new Date()) {
  if (!isOpenMatch(f) || !f.kickoff) return false
  const start = kickoffDate(f)?.getTime() ?? Infinity
  return start <= now.getTime() && now.getTime() < start + MATCH_WINDOW_MS
}

/** The match should be over but no final score has been recorded yet. */
export function isAwaitingResult(f: Fixture, now = new Date()) {
  if (!isOpenMatch(f) || isLive(f, now)) return false
  const end = f.kickoff
    ? (kickoffDate(f)?.getTime() ?? Infinity) + MATCH_WINDOW_MS
    : new Date(`${f.date}T23:59:00+07:00`).getTime()
  return end <= now.getTime()
}

/** True while a match is live or just ended, so the app should keep polling for the score. */
export function needsScorePolling(list: Fixture[], now = new Date()) {
  return list.some((f) => {
    if (!isLive(f, now) && !isAwaitingResult(f, now)) return false
    const start = kickoffDate(f)?.getTime() ?? 0
    return now.getTime() - start < POLL_WINDOW_MS
  })
}

export function statusLabel(f: Fixture, now = new Date(), locale: Locale = 'en') {
  if (isLive(f, now)) return t(locale, 'common.inProgress')
  if (isAwaitingResult(f, now)) return t(locale, 'common.awaitingResult')
  const key = f.status === 'tba' ? 'common.dateTba' : (`common.${f.status}` as const)
  const translated = t(locale, key)
  return translated === f.status ? STATUS_LABEL[f.status] : translated
}

export function isUpcoming(f: Fixture, now = new Date()) {
  if (f.status === 'finished' || f.status === 'cancelled') return false
  if (!f.date) return true
  return f.date >= todayKeyWIB(now)
}

export function sortFixtures(list: Fixture[]) {
  return [...list].sort((a, b) => {
    if (!a.date) return 1
    if (!b.date) return -1
    return (a.date + (a.kickoff ?? '99')).localeCompare(b.date + (b.kickoff ?? '99'))
  })
}

export function formatLongDate(date: string | null, locale: Locale = 'en') {
  if (!date) return t(locale, 'common.dateTba')
  return new Date(`${date}T12:00:00+07:00`).toLocaleDateString(
    locale === 'id' ? 'id-ID' : locale === 'su' ? 'id-ID' : 'en-GB',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: TZ,
    },
  )
}

export function formatShortDate(date: string | null, locale: Locale = 'en') {
  if (!date) return t(locale, 'common.tba')
  return new Date(`${date}T12:00:00+07:00`).toLocaleDateString(
    locale === 'id' ? 'id-ID' : locale === 'su' ? 'id-ID' : 'en-GB',
    {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: TZ,
    },
  )
}

export function shortTeam(name: string) {
  return name
    .replace(/ (FC|Samarinda|Surabaya|Jakarta|Makassar|Kediri|Jepara|Sleman|Yogyakarta|Tangerang|Presisi|Kalteng FC)$/i, '')
    .replace(/^FC /, '')
    .toUpperCase()
}

export function teamInitials(name: string) {
  if (name === 'TBD') return '?'
  const words = name.replace(/[^\p{L}\s'-]/gu, '').split(/\s+/).filter(Boolean)
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase()
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

export function homeAway(f: Fixture) {
  const persib = 'Persib Bandung'
  if (f.venueType === 'away') return { home: f.opponent, away: persib }
  return { home: persib, away: f.opponent }
}

export function scoreline(f: Fixture) {
  if (!f.score) return null
  const { persib, opponent } = f.score
  return f.venueType === 'away' ? `${opponent}–${persib}` : `${persib}–${opponent}`
}

export function resultOutcome(f: Fixture): 'W' | 'D' | 'L' | null {
  if (!hasValidScore(f)) return null
  const { persib, opponent } = f.score!
  if (persib > opponent) return 'W'
  if (persib < opponent) return 'L'
  return 'D'
}

export function venueLabel(f: Fixture, locale: Locale = 'en') {
  if (f.stadium) return f.city ? `${f.stadium}, ${f.city}` : f.stadium
  const suffix = t(locale, 'common.venueTba')
  if (f.venueType === 'home') return `Bandung · ${suffix}`
  if (f.city) return `${f.city} · ${suffix}`
  return suffix
}

export const STATUS_LABEL: Record<Fixture['status'], string> = {
  finished: 'Finished',
  scheduled: 'Scheduled',
  tentative: 'Provisional',
  tba: 'Date TBA',
  postponed: 'Postponed',
  cancelled: 'Cancelled',
}

/** Whether a fixture belongs to the selected competition (or every one). */
export function matchesCompetition(
  f: Fixture,
  competition: CompetitionId | 'ALL',
): boolean {
  return competition === 'ALL' || f.competition === competition
}

export function matchesQuery(f: Fixture, q: string, locale: Locale = 'en') {
  if (!q) return true
  const comp = COMPETITION_MAP[f.competition]
  const hay = [
    f.opponent,
    comp.name,
    comp.short,
    f.round,
    f.stadium ?? '',
    f.city ?? '',
    f.date ?? 'tba',
    formatLongDate(f.date, locale),
    statusLabel(f, new Date(), locale),
    f.status,
    f.venueType,
  ]
    .join(' ')
    .toLowerCase()
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => hay.includes(t))
}
