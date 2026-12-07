import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlayerRecord } from '../lib/players'

const players = require('../lib/players') as typeof import('../lib/players')

function record(id: string, displayName: string, aliases: string[] = []): PlayerRecord {
  return { id, displayName, aliases }
}

test('player names normalize case, whitespace, punctuation and diacritics', () => {
  assert.equal(players.normalizePlayerName('  Balša   Sekulic  '), 'balsa sekulic')
  assert.equal(players.normalizePlayerName('B. Sekulić'), 'b sekulic')
  assert.equal(players.normalizePlayerName('JÚLIO-CÉSAR'), 'julio cesar')
  assert.equal(players.normalizePlayerName("Luka Menalo ."), 'luka menalo')
})

test('explicit aliases resolve to one stable player id', () => {
  const resolve = players.createPlayerResolver([
    record('balsa-sekulic', 'Balša Sekulic', ['B. Sekulic', 'Balsa Sekulic']),
  ])

  for (const raw of ['Balša Sekulic', 'BALSA SEKULIC', 'B. Sekulić', 'b. sekulic']) {
    const result = resolve(raw)
    assert.equal(result.status, 'resolved')
    if (result.status === 'resolved') {
      assert.equal(result.player.id, 'balsa-sekulic')
      assert.equal(result.player.displayName, 'Balša Sekulic')
    }
  }
})

test('an unambiguous first-name initial plus surname resolves', () => {
  const resolve = players.createPlayerResolver([
    record('luka-menalo', 'Luka Menalo'),
    record('mariano-peralta', 'Mariano Ezequiel Peralta Bauer', ['Mariano Peralta']),
  ])

  const result = resolve('M. Peralta')
  assert.equal(result.status, 'resolved')
  if (result.status === 'resolved') assert.equal(result.player.id, 'mariano-peralta')

  const surname = resolve('L. Menalo')
  assert.equal(surname.status, 'resolved')
  if (surname.status === 'resolved') assert.equal(surname.player.id, 'luka-menalo')
})

test('an initial plus surname shared by two players is ambiguous', () => {
  const resolve = players.createPlayerResolver([
    record('a-one', 'Adam One'),
    record('a-two', 'Andre One'),
  ])

  const result = resolve('A. One')
  assert.equal(result.status, 'ambiguous')
  if (result.status === 'ambiguous') {
    assert.deepEqual(
      result.candidates.map((candidate) => candidate.id).sort(),
      ['a-one', 'a-two'],
    )
  }
})

test('similar surnames are never merged', () => {
  const resolve = players.createPlayerResolver([
    record('balsa-sekulic', 'Balša Sekulic'),
    record('boris-sekulovic', 'Boris Sekulović'),
  ])

  const exact = resolve('Balsa Sekulic')
  assert.equal(exact.status, 'resolved')
  if (exact.status === 'resolved') assert.equal(exact.player.id, 'balsa-sekulic')

  const other = resolve('B. Sekulović')
  assert.equal(other.status, 'resolved')
  if (other.status === 'resolved') assert.equal(other.player.id, 'boris-sekulovic')

  assert.equal(resolve('Sekulic').status, 'unresolved')
})

test('unknown and empty names stay unresolved', () => {
  const resolve = players.createPlayerResolver([record('luka-menalo', 'Luka Menalo')])
  assert.equal(resolve('Unknown Player').status, 'unresolved')
  assert.equal(resolve('   ').status, 'unresolved')
})

test('the audited Júlio César variants share one stable id', () => {
  const short = players.resolvePlayerName('Júlio César')
  const full = players.resolvePlayerName('Julio Cesar De Freitas Filho')

  assert.equal(short.status, 'resolved')
  assert.equal(full.status, 'resolved')
  if (short.status === 'resolved' && full.status === 'resolved') {
    assert.equal(short.player.id, 'julio-cesar')
    assert.equal(full.player.id, short.player.id)
    assert.equal(full.player.displayName, 'Júlio César')
  }
})

test('the expanded registry keeps unique, sorted ids and the full squad', () => {
  const additions: Array<[string, string]> = [
    ['Gakuto Notsuda', 'gakuto-notsuda'],
    ['Luciano Guaycochea', 'luciano-guaycochea'],
    ['Sandy Walsh', 'sandy-walsh'],
    ['Ragnar Oratmangoen', 'ragnar-oratmangoen'],
    ['Danijel Loncar', 'danijel-loncar'],
    ['Eliano Reijnders', 'eliano-reijnders'],
    ['Ikhwan Tanamal', 'ikhwan-tanamal'],
    ['Kakang Rudianto', 'kakang-rudianto'],
    ['Dedi Kusnandar', 'dedi-kusnandar'],
    ['Nazriel Alfaro', 'nazriel-alfaro'],
    ['Rafi Rasyiq', 'rafi-rasyiq'],
    ['Athaya Zahran', 'athaya-zahran'],
  ]

  for (const player of players.PLAYERS) {
    assert.match(player.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${player.id} should be kebab-case`)
  }

  for (const [displayName, id] of additions) {
    const matches = players.PLAYERS.filter((player) => player.id === id)
    assert.equal(matches.length, 1, `${id} should be registered exactly once`)
    assert.equal(matches[0].displayName, displayName)
    assert.ok(Array.isArray(matches[0].aliases))
  }

  const ids = players.PLAYERS.map((player) => player.id)
  assert.equal(new Set(ids).size, ids.length, 'player ids must stay unique')
  assert.deepEqual(ids, [...ids].sort(), 'player ids must stay sorted')
})

test('the supplied squad additions resolve to their canonical ids', () => {
  const additions: Array<[string, string]> = [
    ['Gakuto Notsuda', 'gakuto-notsuda'],
    ['Luciano Guaycochea', 'luciano-guaycochea'],
    ['Sandy Walsh', 'sandy-walsh'],
    ['Ragnar Oratmangoen', 'ragnar-oratmangoen'],
    ['Danijel Loncar', 'danijel-loncar'],
    ['Eliano Reijnders', 'eliano-reijnders'],
    ['Ikhwan Tanamal', 'ikhwan-tanamal'],
    ['Kakang Rudianto', 'kakang-rudianto'],
    ['Dedi Kusnandar', 'dedi-kusnandar'],
    ['Nazriel Alfaro', 'nazriel-alfaro'],
    ['Rafi Rasyiq', 'rafi-rasyiq'],
    ['Athaya Zahran', 'athaya-zahran'],
  ]

  for (const [displayName, id] of additions) {
    const resolution = players.resolvePlayerName(displayName)
    assert.equal(resolution.status, 'resolved', `${displayName} should resolve`)
    if (resolution.status === 'resolved') {
      assert.equal(resolution.player.id, id)
    }
  }
})

test('every audited scorer spelling resolves through the real registry', () => {
  const aliases = [
    'Balša Sekulic',
    'Balsa Sekulic',
    'B. Sekulić',
    'Luka Menalo',
    'L. Menalo',
    'Mariano Peralta',
    'Mariano Ezequiel Peralta Bauer',
    'M. Peralta',
    'Uilliam Barros Pereira',
    'Uilliam Barros',
    'Adam Alis Setyano',
    'A. Alis',
    'Beckham Putra Nugraha',
    'Beckham Putra',
    'Júlio César',
    'Julio Cesar De Freitas Filho',
    'Marc Anthony Klok',
    'Patricio Martin Matricardi',
    'Thom Jan Marinus Haye',
    'Berguinho',
  ]

  for (const raw of aliases) {
    assert.equal(players.resolvePlayerName(raw).status, 'resolved', `${raw} should resolve`)
  }
})
