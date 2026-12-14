import { createHash } from 'node:crypto'
import type { CompetitionId, RawFixture } from '@/lib/types'

const PERSIB_NAME = 'Persib Bandung'
export const MAX_QUERIES_PER_FIXTURE = 3

interface CompetitionProfile {
  /** Search-friendly competition names, most useful first. */
  queryAliases: string[]
  /** Normalized phrases accepted as competition context in a video. */
  matchTerms: string[]
}

/**
 * One place for competition naming. Query aliases keep search recall high while
 * match terms let scoring accept any official variant without adding unrelated
 * competition words to the query itself.
 */
const COMPETITION_PROFILES: Record<CompetitionId, CompetitionProfile> = {
  SL: {
    queryAliases: ['BRI Super League', 'Liga 1'],
    matchTerms: [
      'bri super league',
      'super league',
      'indonesian super league',
      'liga 1',
      'ileague',
      'i league',
    ],
  },
  ACL2: {
    queryAliases: ['AFC Champions League Two', 'ACL Two'],
    matchTerms: [
      'afc champions league two',
      'afc champions league 2',
      'acl two',
      'afc champions league',
      'afc',
    ],
  },
  ACC: {
    queryAliases: ['Shopee Cup', 'ASEAN Club Championship'],
    matchTerms: ['shopee cup', 'asean club championship', 'asean championship', 'acc'],
  },
  ILC: {
    queryAliases: ['I-League Cup', 'I League Cup'],
    matchTerms: ['i league cup', 'ileague cup', 'ilc'],
  },
  PI: {
    queryAliases: ['Piala Indonesia'],
    matchTerms: ['piala indonesia', 'piala'],
  },
  FR: {
    queryAliases: ['Friendly'],
    matchTerms: ['friendly', 'friendlies'],
  },
}

const OPPONENT_STOP_WORDS = new Set(['the', 'fc', 'fk', 'sc', 'club', 'united'])
const TITLE_REJECT_TERMS = [
  'prediksi',
  'prediction',
  'preview',
  'pratinjau',
  'lineup',
  'line up',
  'starting xi',
  'susunan pemain',
  'head to head',
  'h2h',
  'jadwal',
  'schedule',
  'upcoming',
  'akan datang',
  'live',
  'streaming',
  'siaran langsung',
  'where to watch',
]
const TITLE_UNRELATED_TERMS = [
  'compilation',
  'compilasi',
  'top goals',
  'best goals',
  'skills',
  'training',
  'latihan',
  'podcast',
  'reaction',
  'reaksi',
  'fan cam',
  'vlog',
  'tiktok',
]
const FULL_MATCH_TERMS = [
  'full match',
  'full pertandingan',
  'full replay',
  'replay lengkap',
  'pertandingan penuh',
  'full game',
  '90 menit',
  '90 minutes',
]
const DESCRIPTION_REJECT_TERMS = [
  'prediksi',
  'prediction',
  'preview',
  'lineup',
  'line up',
  'starting xi',
  'susunan pemain',
  'head to head',
  'h2h',
]
const DESCRIPTION_NEGATIVE_TERMS = ['jadwal', 'schedule', 'live streaming', 'siaran langsung']
const MAX_HIGHLIGHT_SECONDS = 45 * 60
const COMPETITION_ONLY_WINDOW_DAYS = 60

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Word boundaries keep short codes and substrings from matching unrelated words. */
function containsTerm(text: string, term: string): boolean {
  if (!term) return false
  return new RegExp(`\\b${escapeRegExp(term)}\\b`).test(text)
}

function teamOrder(fixture: RawFixture): [string, string] {
  return fixture.venueType === 'away'
    ? [fixture.opponent.trim(), PERSIB_NAME]
    : [PERSIB_NAME, fixture.opponent.trim()]
}

function scorelineFor(fixture: RawFixture, firstTeam: string): string | null {
  if (!fixture.score) return null
  return firstTeam === PERSIB_NAME
    ? `${fixture.score.persib}-${fixture.score.opponent}`
    : `${fixture.score.opponent}-${fixture.score.persib}`
}

function dedupeQueries(values: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    const query = value.replace(/\s+/g, ' ').trim()
    const key = normalize(query)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(query)
  }
  return out
}

/**
 * Ordered, quota-aware query variants for one fixture.
 *
 * 1. Both teams in venue order + highlights (highest recall, no noise).
 * 2. Primary competition alias.
 * 3. Canonical scoreline, numeric date, or a second competition alias.
 */
export function buildSearchQueries(fixture: RawFixture): string[] {
  const [first, second] = teamOrder(fixture)
  const profile = COMPETITION_PROFILES[fixture.competition]
  const variants = [
    `${first} ${second} highlights`,
    ...profile.queryAliases.slice(0, 1).map((alias) => `${first} ${second} ${alias} highlights`),
  ]

  const scoreline = scorelineFor(fixture, first)
  if (scoreline) {
    variants.push(`${first} ${second} ${scoreline} highlights`)
  } else if (fixture.date) {
    variants.push(`${first} ${second} ${fixture.date} highlights`)
  } else if (profile.queryAliases[1]) {
    variants.push(`${first} ${second} ${profile.queryAliases[1]} highlights`)
  }

  return dedupeQueries(variants).slice(0, MAX_QUERIES_PER_FIXTURE)
}

/** Primary query kept for callers that only need one search. */
export function buildSearchQuery(fixture: RawFixture): string {
  return buildSearchQueries(fixture)[0] ?? `${PERSIB_NAME} ${fixture.opponent} highlights`
}

/** Fingerprint of the exact query set, stored with candidates for diagnostics. */
export function searchQueryHash(fixture: RawFixture): string {
  return createHash('sha256')
    .update(JSON.stringify({ fixtureId: fixture.id, queries: buildSearchQueries(fixture) }))
    .digest('hex')
    .slice(0, 16)
}

export interface ScoreCandidateInput {
  title: string
  description: string
  channelTitle: string
  publishedAt: string
  durationSeconds: number
}

export interface CandidateScore {
  score: number
  reasons: string[]
  /** False when a required fixture-specific signal is missing. */
  qualifying: boolean
  /** Human-readable reason when qualifying is false. */
  rejection?: string
}

interface DateSignals {
  exact: boolean
  written: boolean
  numeric: boolean
  month: boolean
}

interface ScoreSignals {
  canonical: boolean
  reverse: boolean
}

function dateSignals(fixture: RawFixture, text: string): DateSignals {
  const out: DateSignals = { exact: false, written: false, numeric: false, month: false }
  if (!fixture.date) return out

  out.exact = text.includes(normalize(fixture.date))

  const date = new Date(`${fixture.date}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return out

  const long = normalize(
    date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  )
  const short = normalize(
    date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  )
  out.written = text.includes(long) || text.includes(short)

  const day = date.getUTCDate()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const year = String(date.getUTCFullYear())
  out.numeric =
    text.includes(`${day} ${month} ${year}`) ||
    text.includes(`${String(day).padStart(2, '0')} ${month} ${year}`)

  const monthName = normalize(
    date.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }),
  )
  out.month = monthName.length > 3 && text.includes(monthName)

  return out
}

function hasScoreline(text: string, pair: string): boolean {
  return new RegExp(`(?:^|\\s)${escapeRegExp(pair)}(?:\\s|$)`).test(text)
}

function scoreSignals(fixture: RawFixture, text: string): ScoreSignals {
  if (!fixture.score) return { canonical: false, reverse: false }

  const persibFirst = `${fixture.score.persib} ${fixture.score.opponent}`
  const opponentFirst = `${fixture.score.opponent} ${fixture.score.persib}`
  const canonicalFirst = fixture.venueType === 'away' ? opponentFirst : persibFirst
  const reverseFirst = fixture.venueType === 'away' ? persibFirst : opponentFirst

  return {
    canonical: hasScoreline(text, canonicalFirst),
    reverse: reverseFirst !== canonicalFirst && hasScoreline(text, reverseFirst),
  }
}

/** Kick-off in WIB, falling back to the start of the match day when unknown. */
export function fixtureKickoffTime(fixture: RawFixture): number | null {
  if (!fixture.date) return null
  const kickoff =
    fixture.kickoff && /^\d{2}:\d{2}$/.test(fixture.kickoff) ? fixture.kickoff : '00:00'
  const time = Date.parse(`${fixture.date}T${kickoff}:00+07:00`)
  return Number.isFinite(time) ? time : null
}

function reject(score: number, reasons: string[], rejection: string): CandidateScore {
  return { score: Math.round(score), reasons, qualifying: false, rejection }
}

/**
 * Deterministic relevance scoring with required fixture-specific signals.
 *
 * A candidate must mention the opponent, identify Persib (directly or through
 * strong fixture context), and contain at least one of: match date, scoreline,
 * or competition context. Predictions, previews, live streams, full-match
 * replays, unrelated compilations, and pre-match uploads are rejected outright.
 */
export function scoreCandidate(
  fixture: RawFixture,
  candidate: ScoreCandidateInput,
): CandidateScore {
  const text = normalize(`${candidate.title} ${candidate.description}`)
  const title = normalize(candidate.title)
  const description = normalize(candidate.description)
  const channel = normalize(candidate.channelTitle)
  const reasons: string[] = []
  let score = 0

  const kickoff = fixtureKickoffTime(fixture)
  const publishedTime = Date.parse(candidate.publishedAt)
  if (kickoff !== null && Number.isFinite(publishedTime) && publishedTime < kickoff) {
    return reject(0, ['Published before kick-off'], 'Video was published before the match')
  }

  if (candidate.durationSeconds > MAX_HIGHLIGHT_SECONDS) {
    return reject(0, ['Duration looks like a full match'], 'Duration looks like a full-match replay')
  }

  const rejectedTitleTerm =
    TITLE_REJECT_TERMS.find((term) => containsTerm(title, term)) ??
    TITLE_UNRELATED_TERMS.find((term) => containsTerm(title, term)) ??
    FULL_MATCH_TERMS.find((term) => containsTerm(title, term))
  if (rejectedTitleTerm) {
    return reject(
      0,
      [`Title contains "${rejectedTitleTerm}"`],
      'Title looks like a preview, live stream, full match, or unrelated video',
    )
  }

  const rejectedDescriptionTerm = DESCRIPTION_REJECT_TERMS.find((term) =>
    containsTerm(description, term),
  )
  if (rejectedDescriptionTerm) {
    return reject(
      0,
      [`Description contains "${rejectedDescriptionTerm}"`],
      'Description looks like a preview or prediction',
    )
  }

  const opponentTokens = normalize(fixture.opponent)
    .split(' ')
    .filter((word) => word.length > 2 && !OPPONENT_STOP_WORDS.has(word))
  const matchedOpponentTokens = opponentTokens.filter((word) => containsTerm(text, word))
  const fullOpponent = normalize(fixture.opponent)
  const fullOpponentMentioned = fullOpponent.length > 3 && containsTerm(text, fullOpponent)
  const mentionsOpponent = fullOpponentMentioned || matchedOpponentTokens.length > 0
  const mentionsPersib = /\bpersib\b|\bbandung\b/.test(text)

  if (!mentionsOpponent) {
    return reject(0, ['Opponent not mentioned'], 'Opponent is not mentioned')
  }

  const dates = dateSignals(fixture, text)
  const scores = scoreSignals(fixture, text)
  const competitionTerms = COMPETITION_PROFILES[fixture.competition]?.matchTerms ?? []
  const competitionMatched = competitionTerms.some((term) => containsTerm(text, term))
  const hasDateSignal = dates.exact || dates.written || dates.numeric
  const hasScoreSignal = scores.canonical || scores.reverse
  const hasStrongFixtureSignal = hasDateSignal || hasScoreSignal
  const hasFixtureSignal = hasStrongFixtureSignal || competitionMatched

  if (!mentionsPersib && !(competitionMatched && hasDateSignal && hasScoreSignal)) {
    return reject(0, ['Persib not identified'], 'Persib could not be identified from the video')
  }
  if (!hasFixtureSignal) {
    return reject(
      0,
      ['No fixture-specific evidence'],
      'No match date, scoreline, or competition context matched',
    )
  }

  if (fixture.date && Number.isFinite(publishedTime)) {
    const matchDay = Date.parse(`${fixture.date}T00:00:00+07:00`)
    if (Number.isFinite(matchDay) && !hasStrongFixtureSignal && competitionMatched) {
      const days = (publishedTime - matchDay) / 86_400_000
      if (days > COMPETITION_ONLY_WINDOW_DAYS) {
        return reject(
          0,
          ['Only competition context matched'],
          'Only competition context matched and the upload is too far from the match date',
        )
      }
    }
  }

  const years = [...new Set(text.match(/\b20\d{2}\b/g) ?? [])]
  const fixtureYear = fixture.date?.slice(0, 4)
  if (
    fixtureYear &&
    years.length > 0 &&
    !years.includes(fixtureYear) &&
    !hasStrongFixtureSignal
  ) {
    return reject(0, ['Different season referenced'], 'Video references a different season')
  }

  if (mentionsPersib && mentionsOpponent) {
    score += 35
    reasons.push('Both teams mentioned')
  } else if (mentionsPersib) {
    score += 16
    reasons.push('Persib mentioned')
  } else {
    score += 16
    reasons.push('Opponent mentioned')
  }

  if (fullOpponentMentioned) {
    score += 18
    reasons.push('Full opponent name found')
  }
  if (matchedOpponentTokens.length > 0) {
    score += Math.min(12, matchedOpponentTokens.length * 4)
    reasons.push(
      `${matchedOpponentTokens.length} opponent keyword${
        matchedOpponentTokens.length === 1 ? '' : 's'
      } matched`,
    )
  }

  if (dates.exact) {
    score += 14
    reasons.push('Exact match date found')
  } else if (dates.written) {
    score += 10
    reasons.push('Written match date found')
  } else if (dates.numeric) {
    score += 8
    reasons.push('Numeric match date found')
  } else if (dates.month) {
    score += 4
    reasons.push('Match month found')
  }

  if (scores.canonical) {
    score += 14
    reasons.push('Scoreline found')
  } else if (scores.reverse) {
    score += 10
    reasons.push('Reverse scoreline found')
  }

  if (competitionMatched) {
    score += 8
    reasons.push('Competition context matched')
  }

  if (/\b(highlights?|gol|goals?|cuplikan|momen|resume)\b/.test(text)) {
    score += 10
    reasons.push('Highlight keywords found')
  }
  if (/persib|official|league|afc|asean|klub|liga|indosiar|tv/i.test(channel)) {
    score += 5
    reasons.push('Channel looks official')
  }
  if (candidate.durationSeconds >= 60 && candidate.durationSeconds <= MAX_HIGHLIGHT_SECONDS) {
    score += 5
    reasons.push('Duration looks like a highlight package')
  } else if (candidate.durationSeconds >= 20) {
    score += 2
    reasons.push('Short clip duration')
  }

  if (kickoff !== null && Number.isFinite(publishedTime)) {
    const days = Math.abs(publishedTime - kickoff) / 86_400_000
    if (days <= 7) {
      score += 6
      reasons.push('Published close to match date')
    } else if (days <= 30) {
      score += 4
      reasons.push('Published within a month of the match')
    } else if (days <= 90) {
      score += 2
    } else if (days > 365) {
      score -= 4
    }
  }

  const descriptionHits = DESCRIPTION_NEGATIVE_TERMS.filter((term) =>
    containsTerm(description, term),
  ).length
  if (descriptionHits > 0) {
    score -= Math.min(24, descriptionHits * 8)
    reasons.push('Description contains preview/live wording')
  }

  return {
    score: Math.round(score),
    reasons: reasons.slice(0, 6),
    qualifying: true,
  }
}
