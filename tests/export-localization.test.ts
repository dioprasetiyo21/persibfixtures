import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Fixture } from '../lib/types'

const exportsLib = require('../lib/export') as typeof import('../lib/export')

const fixture: Fixture = {
  id: 'share-test',
  competition: 'SL',
  round: 'Pekan 3',
  date: '2027-01-10',
  kickoff: '19:00',
  kickoffConfirmed: true,
  opponent: 'Persija Jakarta',
  venueType: 'home',
  stadium: 'Stadion Si Jalak Harupat',
  city: 'Bandung',
  status: 'scheduled',
  source: { name: 'Official', url: 'https://example.test' },
  verifiedAt: '2026-12-01',
}

test('share text uses the active language for known fixture phrases', () => {
  const en = exportsLib.shareText(fixture, 'en')
  const id = exportsLib.shareText(fixture, 'id')
  assert.match(en, /Matchday 3/)
  assert.match(id, /Pekan 3/)
  assert.match(en, /Stadion Si Jalak Harupat, Bandung/)
  assert.match(id, /Stadion Si Jalak Harupat, Bandung/)
  assert.ok(en.includes('Persib Bandung vs Persija Jakarta'))
  assert.ok(id.includes('Persib Bandung vs Persija Jakarta'))
})

test('ICS descriptions localize labels and status while keeping source URLs unchanged', () => {
  const en = exportsLib.buildICS([fixture], 'en')
  const id = exportsLib.buildICS([fixture], 'id')
  assert.match(en, /Status: Scheduled/)
  assert.match(id, /Status: Dijadwalkan/)
  assert.match(en, /Source: https:\/\/example\.test/)
  assert.match(id, /Sumber: https:\/\/example\.test/)
  assert.equal((en.match(/BEGIN:VEVENT/g) ?? []).length, 1)
  assert.equal((id.match(/BEGIN:VEVENT/g) ?? []).length, 1)
})
