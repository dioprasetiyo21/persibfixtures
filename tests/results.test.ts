import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fixture, MatchStatus, VenueType } from '../lib/types'

const fixtures = require('../lib/fixtures') as typeof import('../lib/fixtures')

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

function finished(id: string, persib: number, opponent: number, venueType: VenueType = 'home') {
  return fixture({
    id,
    status: 'finished',
    venueType,
    score: { persib, opponent },
  })
}

function add(
  map: Map<string, Fixture[]>,
  item: Fixture,
) {
  if (!item.date) return map
  map.set(item.date, [...(map.get(item.date) ?? []), item])
  return map
}

test('valid finished scores are the only results and W + D + L always equals the finished count', () => {
  const list = [
    finished('w1', 2, 1),
    finished('w2', 3, 0, 'away'),
    finished('d1', 1, 1),
    finished('l1', 0, 2, 'away'),
    fixture({ id: 'scheduled-with-score', status: 'scheduled', score: { persib: 1, opponent: 0 } }),
    fixture({ id: 'no-score', status: 'finished' }),
    fixture({ id: 'negative', status: 'finished', score: { persib: -1, opponent: 0 } }),
    fixture({ id: 'fractional', status: 'finished', score: { persib: 1.5, opponent: 0 } }),
  ]

  const counts = fixtures.resultCounts(list)
  assert.equal(counts.finished, 4)
  assert.equal(counts.w, 2)
  assert.equal(counts.d, 1)
  assert.equal(counts.l, 1)
  assert.equal(counts.w + counts.d + counts.l, counts.finished)
})

test('month summaries use the same date grouping as the calendar', () => {
  const byDate = new Map<string, Fixture[]>()
  for (let i = 1; i <= 5; i++) {
    add(byDate, finished(`nov-w-${i}`, 2, 0, i % 2 === 0 ? 'away' : 'home'))
  }
  add(byDate, finished('nov-l-1', 0, 1, 'away'))
  add(byDate, finished('nov-l-2', 1, 3))
  add(
    byDate,
    fixture({
      id: 'dec-w',
      date: '2026-12-01',
      status: 'finished',
      score: { persib: 4, opponent: 1 },
    }),
  )
  add(
    byDate,
    fixture({
      id: 'nov-postponed',
      date: '2026-11-30',
      status: 'postponed',
      score: { persib: 2, opponent: 0 },
    }),
  )

  const november = fixtures.summarizeMonthResults(byDate, '2026-11')
  assert.equal(november.finished, 7)
  assert.equal(november.w, 5)
  assert.equal(november.d, 0)
  assert.equal(november.l, 2)
  assert.equal(november.w + november.d + november.l, november.finished)
})

test('hasValidScore and resultOutcome evaluate Persib from both home and away fixtures', () => {
  const homeWin = finished('home-win', 2, 1, 'home')
  const awayWin = finished('away-win', 2, 1, 'away')
  const awayLoss = finished('away-loss', 1, 2, 'away')
  assert.equal(fixtures.hasValidScore(homeWin), true)
  assert.equal(fixtures.resultOutcome(homeWin), 'W')
  assert.equal(fixtures.resultOutcome(awayWin), 'W')
  assert.equal(fixtures.resultOutcome(awayLoss), 'L')
  assert.equal(fixtures.scoreline(awayWin), '1–2')
  assert.equal(fixtures.hasValidScore(fixture({ id: 'postponed', status: 'postponed' as MatchStatus, score: { persib: 1, opponent: 0 } })), false)
})

test('calendar dates, weekdays and status labels follow the selected language', () => {
  assert.equal(fixtures.monthLabel('2026-11', 'long', 'en'), 'November 2026')
  assert.equal(fixtures.monthLabel('2026-11', 'long', 'id'), 'November 2026')
  assert.equal(fixtures.monthLabel('2026-05', 'short', 'id'), 'Mei 2026')
  assert.equal(fixtures.weekdayLabels('en')[0], 'MON')
  assert.equal(fixtures.weekdayLabels('id')[0], 'SEN')
  assert.equal(fixtures.statusLabel(fixture({ id: 'done', status: 'finished' }), new Date(), 'en'), 'Finished')
  assert.equal(fixtures.statusLabel(fixture({ id: 'done', status: 'finished' }), new Date(), 'id'), 'Selesai')
})
