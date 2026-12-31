import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CompetitionId, Fixture } from '../lib/types'

const stats = require('../lib/season-stats') as typeof import('../lib/season-stats')
const players = require('../lib/players') as typeof import('../lib/players')
const dataset = require('../data/fixtures.json') as { fixtures: Fixture[] }

function fixture(overrides: Partial<Fixture> = {}): Fixture {
  return {
    id: 'fixture',
    competition: 'SL',
    round: 'Pekan 1',
    date: '2026-11-03',
    kickoff: '19:00',
    kickoffConfirmed: true,
    opponent: 'Persija Jakarta',
    venueType: 'home',
    stadium: 'Stadion Si Jalak Harupat',
    status: 'scheduled',
    source: { name: 'Official', url: 'https://example.test' },
    verifiedAt: '2026-11-01',
    ...overrides,
  }
}

function finished(
  id: string,
  persib: number,
  opponent: number,
  notes?: string,
  competition: CompetitionId = 'SL',
): Fixture {
  return fixture({
    id,
    competition,
    status: 'finished',
    score: { persib, opponent },
    notes,
  })
}

function parsedPersibGoals(notes: string | undefined): number {
  return stats
    .parseGoalsNote(notes)
    .filter((entry) => !entry.opponentTag && !entry.ownGoal)
    .reduce((total, entry) => total + entry.count, 0)
}

function resolveWithoutRagnar() {
  return players.createPlayerResolver(
    players.PLAYERS.filter((player) => player.id !== 'ragnar-oratmangoen'),
  )
}

test('parser handles a brace with a minute list as one entry', () => {
  const entries = stats.parseGoalsNote("Goals: B. Sekulić (2) 12', 66'.")
  assert.equal(entries.length, 1)
  assert.equal(entries[0].count, 2)
  assert.equal(entries[0].playerName, 'B. Sekulić')
  assert.deepEqual(entries[0].minutes, ["12'", "66'"])
})

test('parser keeps an opponent brace and trailing team tag out of Persib scorers', () => {
  const entries = stats.parseGoalsNote(
    "Goals: Hokky Caraka Bintang Brilliant (2) 45', 53' (Persita).",
  )
  assert.equal(entries.length, 1)
  assert.equal(entries[0].count, 2)
  assert.equal(entries[0].opponentTag, 'Persita')
  assert.equal(entries[0].ownGoal, false)
})

test('parser flags own goals and their team tag', () => {
  const entries = stats.parseGoalsNote("Goals: Júlio César 71' (OG, Melbourne Victory).")
  assert.equal(entries.length, 1)
  assert.equal(entries[0].ownGoal, true)
  assert.equal(entries[0].opponentTag, 'Melbourne Victory')
  assert.equal(entries[0].count, 1)
})

test('parser keeps penalties as normal goals', () => {
  const entries = stats.parseGoalsNote("Goals: Mariano Peralta 45' (pen).")
  assert.equal(entries.length, 1)
  assert.equal(entries[0].penaltyGoal, true)
  assert.equal(entries[0].count, 1)
})

test('parser separates multiple scorers but not minutes', () => {
  const entries = stats.parseGoalsNote("Goals: Luka Menalo 12', Balša Sekulic 66' (pen).")
  assert.deepEqual(
    entries.map((entry) => entry.playerName),
    ['Luka Menalo', 'Balša Sekulic'],
  )
  assert.equal(entries[1].penaltyGoal, true)
})

test('parser strips trailing punctuation from a name', () => {
  const entries = stats.parseGoalsNote('Goals: Luka Menalo .')
  assert.equal(entries.length, 1)
  assert.equal(entries[0].playerName, 'Luka Menalo')
})

test('notes without a Goals sentence produce no scorers', () => {
  assert.deepEqual(stats.parseGoalsNote('Kickoff moved to 20:00 WIB.'), [])
  assert.deepEqual(stats.parseGoalsNote(''), [])
  assert.deepEqual(stats.parseGoalsNote(undefined), [])
})

test('only completed fixtures with a valid score are counted', () => {
  const result = stats.computeSeasonStatistics([
    finished('done', 2, 1, "Goals: Luka Menalo 10', 20'."),
    fixture({ id: 'scheduled-with-score', status: 'scheduled', score: { persib: 5, opponent: 0 } }),
    fixture({ id: 'postponed-with-score', status: 'postponed', score: { persib: 3, opponent: 0 } }),
    fixture({ id: 'cancelled-with-score', status: 'cancelled', score: { persib: 4, opponent: 0 } }),
    fixture({ id: 'finished-no-score', status: 'finished' }),
    fixture({ id: 'fractional', status: 'finished', score: { persib: 1.5, opponent: 0 } }),
  ])

  assert.equal(result.goalsFor, 2)
  assert.equal(result.goalsAgainst, 1)
  assert.equal(result.results.finished, 1)
  assert.equal(result.results.w, 1)
})

test('goals for and against come from the score, not the notes', () => {
  // acc-01: the score is 3-1 but the notes only list Persib's three goals.
  const result = stats.computeSeasonStatistics([
    finished('acc-01', 3, 1, "Goals: Uilliam Barros 12', Luka Menalo 40', M. Peralta 77'."),
  ])

  assert.equal(result.goalsFor, 3)
  assert.equal(result.goalsAgainst, 1)
})

test('wins, draws and losses stay separate', () => {
  const result = stats.computeSeasonStatistics([
    finished('w1', 2, 1),
    finished('w2', 3, 0),
    finished('d1', 1, 1),
    finished('l1', 0, 2),
  ])

  assert.equal(result.results.w, 2)
  assert.equal(result.results.d, 1)
  assert.equal(result.results.l, 1)
  assert.equal(result.results.finished, 4)
})

test('statistics follow the selected competition only', () => {
  const fixtures = [
    finished('sl-1', 2, 1, "Goals: Luka Menalo 10'.", 'SL'),
    finished('sl-2', 1, 1, "Goals: Luka Menalo 50'.", 'SL'),
    finished('acl-1', 3, 0, "Goals: Luka Menalo 15'.", 'ACL2'),
  ]

  const sl = stats.computeSeasonStatistics(fixtures, { competition: 'SL' })
  assert.equal(sl.goalsFor, 3)
  assert.equal(sl.goalsAgainst, 2)
  assert.equal(sl.results.finished, 2)
  assert.equal(sl.topScorers[0].goals, 2)

  const acl = stats.computeSeasonStatistics(fixtures, { competition: 'ACL2' })
  assert.equal(acl.goalsFor, 3)
  assert.equal(acl.goalsAgainst, 0)
  assert.equal(acl.results.finished, 1)
  assert.equal(acl.topScorers[0].goals, 1)

  const all = stats.computeSeasonStatistics(fixtures, { competition: 'ALL' })
  assert.equal(all.goalsFor, 6)
  assert.equal(all.results.finished, 3)
})

test('aliases aggregate into one player and are never double counted', () => {
  const result = stats.computeSeasonStatistics([
    finished('a', 1, 0, "Goals: Júlio César 5'."),
    finished('b', 1, 0, "Goals: Julio Cesar De Freitas Filho 79'."),
    finished('c', 1, 0, "Goals: Luka Menalo 12', L. Menalo 60'."),
  ])

  const julio = result.topScorers.find((row) => row.playerId === 'julio-cesar')
  const luka = result.topScorers.find((row) => row.playerId === 'luka-menalo')
  assert.equal(julio?.goals, 2)
  assert.equal(luka?.goals, 2)
  assert.equal(result.topScorers.filter((row) => row.playerId === 'julio-cesar').length, 1)
})

test('a registered player still resolves to the canonical identity', () => {
  const result = stats.computeSeasonStatistics([
    finished('sc-1', 3, 0, "Goals: Ragnar Oratmangoen (3) 10', 45', 80'."),
  ])

  assert.deepEqual(result.topScorers, [
    { playerId: 'ragnar-oratmangoen', displayName: 'Ragnar Oratmangoen', goals: 3 },
  ])
  assert.deepEqual(result.diagnostics, [])
})

test('an unregistered scorer still counts under a deterministic fallback identity', () => {
  // The realistic hat-trick example must work even when Ragnar is missing from
  // the registry, so this calculation uses a resolver without his record.
  const result = stats.computeSeasonStatistics(
    [finished('sc-1', 3, 0, "Goals: Ragnar Oratmangoen (3) 10', 45', 80'.")],
    { resolvePlayer: resolveWithoutRagnar() },
  )

  assert.deepEqual(result.topScorers, [
    { playerId: 'name:ragnar-oratmangoen', displayName: 'Ragnar Oratmangoen', goals: 3 },
  ])
  assert.equal(result.diagnostics.length, 1)
  assert.equal(result.diagnostics[0].status, 'unresolved')
  assert.equal(result.diagnostics[0].normalizedName, 'ragnar oratmangoen')
})

test('an ambiguous name counts separately and is never merged into a candidate', () => {
  const resolve = players.createPlayerResolver([
    { id: 'alex-silva', displayName: 'Alex Silva', aliases: [] },
    { id: 'andre-silva', displayName: 'Andre Silva', aliases: [] },
  ])
  const result = stats.computeSeasonStatistics(
    [finished('amb-1', 2, 0, "Goals: A. Silva (2) 10', 70'.")],
    { resolvePlayer: resolve },
  )

  assert.deepEqual(result.topScorers, [
    { playerId: 'name:a-silva', displayName: 'A. Silva', goals: 2 },
  ])
  assert.deepEqual(result.diagnostics, [
    {
      fixtureId: 'amb-1',
      competition: 'SL',
      rawName: 'A. Silva',
      normalizedName: 'a silva',
      status: 'ambiguous',
      candidatePlayerIds: ['alex-silva', 'andre-silva'],
    },
  ])
})

test('diagnostics report unresolved names and ambiguous candidates with context', () => {
  const resolve = players.createPlayerResolver([
    { id: 'alex-silva', displayName: 'Alex Silva', aliases: [] },
    { id: 'andre-silva', displayName: 'Andre Silva', aliases: [] },
  ])
  const result = stats.computeSeasonStatistics(
    [
      finished('sc-unresolved', 1, 0, "Goals: Unknown Trialist 9'.", 'ACL2'),
      finished('sc-ambiguous', 1, 0, "Goals: A. Silva 10'."),
    ],
    { resolvePlayer: resolve },
  )

  assert.deepEqual(result.diagnostics, [
    {
      fixtureId: 'sc-unresolved',
      competition: 'ACL2',
      rawName: 'Unknown Trialist',
      normalizedName: 'unknown trialist',
      status: 'unresolved',
      candidatePlayerIds: [],
    },
    {
      fixtureId: 'sc-ambiguous',
      competition: 'SL',
      rawName: 'A. Silva',
      normalizedName: 'a silva',
      status: 'ambiguous',
      candidatePlayerIds: ['alex-silva', 'andre-silva'],
    },
  ])
})

test('fallback rows aggregate repeated goals and stay deterministic', () => {
  const fixtures = [
    finished('d-1', 3, 0, "Goals: Ragnar Oratmangoen (3) 10', 45', 80'."),
    finished('d-2', 1, 0, "Goals: Ragnar Oratmangoen 30'."),
  ]
  const resolve = resolveWithoutRagnar()

  const first = stats.computeSeasonStatistics(fixtures, { resolvePlayer: resolve })
  const second = stats.computeSeasonStatistics(fixtures, { resolvePlayer: resolve })

  assert.deepEqual(first, second)
  assert.deepEqual(first.topScorers, [
    { playerId: 'name:ragnar-oratmangoen', displayName: 'Ragnar Oratmangoen', goals: 4 },
  ])
  assert.equal(stats.fallbackScorerId('ragnar oratmangoen'), 'name:ragnar-oratmangoen')
  assert.notEqual(stats.fallbackScorerId('ragnar oratmangoen'), stats.fallbackScorerId('ragnar oratmangoen jr'))
})

test('similar surnames are never merged into a registered player', () => {
  const result = stats.computeSeasonStatistics([
    finished('s-1', 1, 0, "Goals: Luka Menalo 10'."),
    finished('s-2', 1, 0, "Goals: Luka Menalovic 20'."),
  ])

  assert.deepEqual(
    result.topScorers.map((row) => row.playerId).sort(),
    ['luka-menalo', 'name:luka-menalovic'],
  )
  assert.deepEqual(
    result.diagnostics.map((diagnostic) => diagnostic.normalizedName),
    ['luka menalovic'],
  )
})

test('own goals and opponent-tagged goals are excluded from the tally', () => {
  const result = stats.computeSeasonStatistics([
    finished('acl-04', 2, 1, "Goals: Júlio César 71' (OG, Melbourne Victory)."),
    finished('sl-11', 0, 2, "Goals: Hokky Caraka Bintang Brilliant (2) 45', 53' (Persita)."),
  ])

  assert.deepEqual(result.topScorers, [])
  assert.equal(result.goalsAgainst, 3)
})

test('penalties count as goals', () => {
  const result = stats.computeSeasonStatistics([
    finished('p', 1, 0, "Goals: Mariano Peralta 45' (pen)."),
  ])

  assert.equal(result.topScorers[0].playerId, 'mariano-peralta')
  assert.equal(result.topScorers[0].goals, 1)
})

test('top five ranks by goals then player id for deterministic ties', () => {
  const fixtures = [
    finished('1', 1, 0, "Goals: Luka Menalo 10'."),
    finished('2', 1, 0, "Goals: Adam Alis 10'."),
    finished('3', 1, 0, "Goals: Balsa Sekulic 10'."),
    finished('4', 1, 0, "Goals: Beckham Putra 10'."),
    finished('5', 1, 0, "Goals: Berguinho 10'."),
    finished('6', 1, 0, "Goals: Júlio César 10'."),
    finished('7', 3, 0, "Goals: Luka Menalo (3) 30', 40', 50'."),
  ]

  const result = stats.computeSeasonStatistics(fixtures, { limit: 5 })
  assert.equal(result.topScorers.length, 5)
  assert.equal(result.topScorers[0].playerId, 'luka-menalo')
  assert.equal(result.topScorers[0].goals, 4)

  const tied = result.topScorers.slice(1).map((row) => row.playerId)
  assert.deepEqual(tied, [
    'adam-alis-setyano',
    'balsa-sekulic',
    'beckham-putra-nugraha',
    'berguinho',
  ])
})

test('the bundled dataset keeps notes goals equal to the Persib score', () => {
  const finishedFixtures = dataset.fixtures.filter(
    (item) => item.status === 'finished' && item.score,
  )
  const mismatches: string[] = []
  let scorerGoals = 0

  for (const item of finishedFixtures) {
    const parsed = parsedPersibGoals(item.notes)
    scorerGoals += parsed
    if (item.score && parsed !== item.score.persib) {
      mismatches.push(
        `${item.id}: notes list ${parsed} Persib goal(s) but the score says ${item.score.persib} — "${item.notes ?? ''}"`,
      )
    }
  }

  // Independent arithmetic over the raw dataset, not via computeSeasonStatistics.
  const expectedPersibGoals = finishedFixtures.reduce(
    (sum, item) => sum + (item.score?.persib ?? 0),
    0,
  )

  const totals = stats.computeSeasonStatistics(dataset.fixtures, { competition: 'ALL' })
  assert.deepEqual(mismatches, [], mismatches.join('\n'))
  assert.ok(expectedPersibGoals > 0, 'the dataset has completed matches with goals')
  assert.equal(scorerGoals, expectedPersibGoals, 'scorer notes reconcile with saved scores')
  assert.equal(totals.goalsFor, expectedPersibGoals, 'season totals reconcile with saved scores')
})

test('goal difference is goals for minus goals against', () => {
  assert.equal(stats.goalDifference(38, 16), 22)
  assert.equal(stats.goalDifference(0, 0), 0)
  assert.equal(stats.goalDifference(5, 9), -4)
})

test('leaderboard slots are always fixed length with null placeholders', () => {
  const rows = stats.topScorerRows(
    [
      { playerId: 'a', displayName: 'A', goals: 3 },
      { playerId: 'b', displayName: 'B', goals: 2 },
    ],
    5,
  )

  assert.equal(rows.length, 5)
  assert.deepEqual(
    rows.map((row) => row?.playerId ?? null),
    ['a', 'b', null, null, null],
  )
  assert.deepEqual(stats.topScorerRows([], 5), [null, null, null, null, null])
})

test('a competition with no completed matches returns an honest empty state', () => {
  const result = stats.computeSeasonStatistics(
    [finished('sl-1', 2, 1, "Goals: Luka Menalo 10'.")],
    { competition: 'ILC' },
  )

  assert.deepEqual(result, {
    goalsFor: 0,
    goalsAgainst: 0,
    results: { w: 0, d: 0, l: 0, finished: 0 },
    topScorers: [],
    diagnostics: [],
  })
})
