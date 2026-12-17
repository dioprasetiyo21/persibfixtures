import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fixture } from '../lib/types'

const dataset = require('../data/fixtures.json') as { fixtures: Fixture[] }
const fixtures = require('../lib/fixtures') as typeof import('../lib/fixtures')
const teamLogos = require('../lib/team-logos') as typeof import('../lib/team-logos')

/** The two AFC-verified legs supplied for the ACL2 Round of 16. */
const VERIFIED_LEGS = [
  {
    id: 'acl-r161',
    competition: 'ACL2',
    round: 'Round of 16',
    date: '2027-02-10',
    kickoff: '19:15',
    kickoffConfirmed: true,
    opponent: 'BG Pathum United',
    venueType: 'away',
    stadium: 'Pathum Thani Stadium',
    status: 'scheduled',
    sourceKey: 'afc',
    verifiedAt: '2026-12-17',
  },
  {
    id: 'acl-r162',
    competition: 'ACL2',
    round: 'Round of 16',
    date: '2027-02-17',
    kickoff: '19:15',
    kickoffConfirmed: true,
    opponent: 'BG Pathum United',
    venueType: 'home',
    stadium: 'Stadion Gelora Bandung Lautan Api',
    status: 'scheduled',
    sourceKey: 'afc',
    verifiedAt: '2026-12-17',
  },
] as const

function findLeg(id: string): Fixture {
  const matches = dataset.fixtures.filter((item) => item.id === id)
  assert.equal(matches.length, 1, `${id} must exist exactly once`)
  return matches[0]
}

test('both ACL2 Round of 16 legs carry the verified AFC records', () => {
  for (const expected of VERIFIED_LEGS) {
    const record = findLeg(expected.id) as unknown as Record<string, unknown>
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(record[key], value, `${expected.id}.${key} must match the AFC record`)
    }
  }
})

test('both legs are scheduled ACL2 Round of 16 matches without invented results', () => {
  for (const expected of VERIFIED_LEGS) {
    const leg = findLeg(expected.id)
    assert.equal(leg.competition, 'ACL2')
    assert.equal(leg.round, 'Round of 16')
    assert.equal(leg.status, 'scheduled')
    assert.equal(leg.score, undefined, 'a scheduled match never carries a score')
    assert.equal(leg.notes, undefined, 'no extra match information is invented')
  }
})

test('home and away rendering puts the right team first for each leg', () => {
  assert.deepEqual(fixtures.homeAway(findLeg('acl-r161')), {
    home: 'BG Pathum United',
    away: 'Persib Bandung',
  })
  assert.deepEqual(fixtures.homeAway(findLeg('acl-r162')), {
    home: 'Persib Bandung',
    away: 'BG Pathum United',
  })
})

test('BG Pathum United reuses the existing ACL2 logo mapping', () => {
  assert.equal(teamLogos.teamLogo('BG Pathum United'), '/logos/sm/acl2-bgpathum.png')
})

test('the new legs keep every other fixture and all ids unique', () => {
  const ids = dataset.fixtures.map((item) => item.id)
  assert.equal(new Set(ids).size, ids.length, 'fixture ids are unique')

  const counts = dataset.fixtures.reduce<Record<string, number>>((totals, item) => {
    totals[item.competition] = (totals[item.competition] ?? 0) + 1
    return totals
  }, {})
  assert.deepEqual(counts, { SL: 34, ACL2: 13, ACC: 7, ILC: 2 })

  // The single Round of 16 placeholder was replaced by the two verified legs.
  assert.equal(dataset.fixtures.filter((item) => item.round === 'Round of 16').length, 2)
})
