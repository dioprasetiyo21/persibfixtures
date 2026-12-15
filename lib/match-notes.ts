import { parseGoalsNote, type GoalsNoteEntry } from './season-stats'
import type { Fixture } from './types'

/**
 * Structured view of a fixture's free-text notes.
 *
 * The stored `notes` field stays the single source of truth. This module only
 * classifies its sentences for presentation: a `Goals:` sentence becomes
 * compact scorer rows, achievement sentences become their own entries, and
 * everything else is preserved verbatim as general notes.
 */

export type GoalTeamKind = 'persib' | 'opponent' | 'explicit'

export interface MatchGoalRow {
  /** Normalised minute, e.g. "06'", "45'" or "90+2'". */
  minute: string
  playerName: string
  team: GoalTeamKind
  /** Team name shown as the secondary line. */
  teamLabel: string
  penalty: boolean
  ownGoal: boolean
}

export interface MatchAchievement {
  /** Original sentence, unmodified. */
  text: string
  /** Group letter when the sentence names a group, e.g. "E". */
  group: string | null
  /** Only set when the note itself supports the claim. */
  badge: 'qualified' | null
}

export interface ParsedMatchNotes {
  goals: MatchGoalRow[]
  /** Number of listed goals, or null when the list could not be expanded reliably. */
  goalCount: number | null
  achievements: MatchAchievement[]
  /** Every sentence not rendered as structured goals or achievements. */
  general: string[]
}

const PERSIB_LABEL = 'Persib'
const TEAM_STOP_WORDS = new Set(['the', 'fc', 'cf', 'sc', 'club', 'afc'])

const MINUTE_PATTERN = /^(\d{1,3})(\+\d{1,2})?'?$/
const STRONG_ACHIEVEMENT = /\b(qualified|qualifies|secured|clinched|champions|winners|advanced|progressed)\b/
const WEAK_ACHIEVEMENT = /\b(qualification|advance|advances|progress)\b/
const QUALIFIED_BADGE = /\b(qualified|qualifies|qualification|secured|clinched|advance|advanced)\b/

/** Same sentence split as the scorer parser, so initials like "B. Sekulić" stay intact. */
function splitNoteSentences(text: string): string[] {
  return text
    .split(/(?<=\.)(?<!\b[A-Z]\.)\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

function isGoalSentence(sentence: string): boolean {
  return /^goals?\s*:/i.test(sentence)
}

/**
 * The initial-aware splitter keeps "B. Sekulić" together inside the Goals
 * sentence, but it also keeps "Group E. Dates…" together. Prose sentences are
 * therefore split on every period so achievements stay single statements.
 */
function splitProseSentences(sentence: string): string[] {
  return sentence
    .split(/(?<=\.)\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function normalizeTeam(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function meaningfulTokens(value: string): string[] {
  return value.split(' ').filter((token) => token.length > 2 && !TEAM_STOP_WORDS.has(token))
}

/**
 * Maps a notes team annotation to the fixture's two sides without guessing.
 * Annotations are written for the opponent ("Seoul", "PSS Sleman"), so short
 * forms are accepted only when their meaningful tokens all belong to one side.
 */
export function resolveAnnotatedTeam(
  annotation: string,
  fixture: Pick<Fixture, 'opponent'>,
): GoalTeamKind | null {
  const tag = normalizeTeam(annotation)
  if (!tag) return null
  if (/\bpersib\b|\bbandung\b/.test(tag)) return 'persib'

  const opponent = normalizeTeam(fixture.opponent)
  if (!opponent) return null
  if (opponent.includes(tag) || tag.includes(opponent)) return 'opponent'

  const tagTokens = meaningfulTokens(tag)
  const opponentTokens = meaningfulTokens(opponent)
  if (tagTokens.length === 0 || opponentTokens.length === 0) return null
  const opponentSet = new Set(opponentTokens)
  if (tagTokens.every((token) => opponentSet.has(token))) return 'opponent'
  const tagSet = new Set(tagTokens)
  if (opponentTokens.every((token) => tagSet.has(token))) return 'opponent'
  return null
}

/** Pads single-digit minutes to two digits while keeping stoppage time intact. */
export function formatGoalMinute(raw: string): string {
  const value = raw.trim()
  const match = value.match(MINUTE_PATTERN)
  if (!match) return value
  return `${match[1].padStart(2, '0')}${match[2] ?? ''}'`
}

function goalTeam(
  entry: GoalsNoteEntry,
  fixture: Pick<Fixture, 'opponent'>,
): { team: GoalTeamKind; label: string } | null {
  if (entry.opponentTag) {
    const resolved = resolveAnnotatedTeam(entry.opponentTag, fixture)
    if (resolved === 'opponent') return { team: 'opponent', label: fixture.opponent }
    if (resolved === 'persib') return { team: 'persib', label: PERSIB_LABEL }
    // The annotation is source text; showing it beats dropping it.
    return { team: 'explicit', label: entry.opponentTag.trim() }
  }
  // An unannotated own goal has no certain beneficiary, so it is not shown.
  if (entry.ownGoal) return null
  return { team: 'persib', label: PERSIB_LABEL }
}

/**
 * Expands grouped entries into one row per minute. `Balsa Sekulic (2) 47', 67'`
 * becomes two rows. An entry without a minute for every goal makes the whole
 * list unreliable, and the caller falls back to the original sentence.
 */
function expandGoals(
  entries: GoalsNoteEntry[],
  fixture: Pick<Fixture, 'opponent'>,
): { rows: MatchGoalRow[]; complete: boolean } {
  const rows: MatchGoalRow[] = []
  let complete = true

  for (const entry of entries) {
    const team = goalTeam(entry, fixture)
    if (!team || entry.minutes.length === 0 || entry.minutes.length < entry.count) {
      complete = false
      continue
    }
    for (const minute of entry.minutes) {
      rows.push({
        minute: formatGoalMinute(minute),
        playerName: entry.playerName,
        team: team.team,
        teamLabel: team.label,
        penalty: entry.penaltyGoal,
        ownGoal: entry.ownGoal,
      })
    }
  }

  return { rows, complete: complete && rows.length > 0 }
}

function detectAchievement(sentence: string): MatchAchievement | null {
  const lower = sentence.toLowerCase()
  // Conditional notes describe what could happen, never what did.
  if (/\bonly if\b/.test(lower)) return null

  const mentionsPersib = /\bpersib\b|\bbandung\b/.test(lower)
  const strong = STRONG_ACHIEVEMENT.test(lower)
  const weak = WEAK_ACHIEVEMENT.test(lower)
  if (!strong && !(weak && mentionsPersib)) return null

  const group = sentence.match(/\bgroup\s+([a-z0-9]+)\b/i)?.[1]?.toUpperCase() ?? null
  return {
    text: sentence,
    group,
    badge: QUALIFIED_BADGE.test(lower) ? 'qualified' : null,
  }
}

/**
 * Splits notes into goals, achievements and general notes. The goals section
 * is only produced when every listed goal can be expanded into an honest row;
 * otherwise the original `Goals:` sentence is kept in general notes.
 */
export function parseMatchNotes(
  notes: string | null | undefined,
  fixture: Pick<Fixture, 'opponent'>,
): ParsedMatchNotes {
  const text = notes?.trim()
  if (!text) return { goals: [], goalCount: null, achievements: [], general: [] }

  const sentences = splitNoteSentences(text)
  const goalSentenceCount = sentences.filter(isGoalSentence).length

  let goals: MatchGoalRow[] = []
  let goalCount: number | null = null
  if (goalSentenceCount === 1) {
    const expansion = expandGoals(parseGoalsNote(text), fixture)
    if (expansion.complete) {
      goals = expansion.rows
      goalCount = goals.length
    }
  }

  const achievements: MatchAchievement[] = []
  const general: string[] = []
  let consumedGoalSentence = false

  for (const sentence of sentences) {
    if (isGoalSentence(sentence)) {
      if (goalCount !== null && !consumedGoalSentence) {
        consumedGoalSentence = true
        continue
      }
      general.push(sentence)
      continue
    }
    for (const part of splitProseSentences(sentence)) {
      const detected = detectAchievement(part)
      if (detected) achievements.push(detected)
      else general.push(part)
    }
  }

  return { goals, goalCount, achievements, general }
}
