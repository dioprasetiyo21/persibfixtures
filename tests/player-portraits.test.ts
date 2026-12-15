import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const portraits = require('../lib/player-portraits') as typeof import('../lib/player-portraits')
const players = require('../lib/players') as typeof import('../lib/players')

const PORTRAIT_DIR = path.join(process.cwd(), 'public', 'players')

test('portrait paths use stable player ids and supported extensions', () => {
  const registered = new Set(players.PLAYERS.map((player) => player.id))

  for (const [id, src] of Object.entries(portraits.PLAYER_PORTRAITS)) {
    assert.ok(registered.has(id), `${id} must exist in the player registry`)
    assert.match(src, new RegExp(`^/players/${id}\\.(png|jpg|webp)$`))
  }
})

test(
  'every portrait file is registered and every mapped portrait exists',
  { skip: !existsSync(PORTRAIT_DIR) },
  () => {
    const files = readdirSync(PORTRAIT_DIR).sort()
    const mapped = Object.values(portraits.PLAYER_PORTRAITS)
      .map((src) => src.replace('/players/', ''))
      .sort()

    for (const file of files) {
      assert.match(
        file,
        /^[a-z0-9]+(?:-[a-z0-9]+)*\.(png|jpg|webp)$/,
        `${file} must be named after a player id`,
      )
      const id = file.replace(/\.(png|jpg|webp)$/, '')
      assert.ok(
        players.PLAYERS.some((player) => player.id === id),
        `${file} does not match a registered player id`,
      )
    }

    assert.deepEqual(mapped, files)
  },
)

test('registered portraits resolve while fallback identities do not', () => {
  assert.equal(portraits.playerPortrait('ragnar-oratmangoen'), '/players/ragnar-oratmangoen.jpg')
  assert.equal(portraits.playerPortrait('sandy-walsh'), '/players/sandy-walsh.jpg')
  assert.equal(portraits.playerPortrait('name:ragnar-oratmangoen'), null)
  assert.equal(portraits.playerPortrait('athaya-zahran'), null)
  assert.equal(portraits.playerPortrait(''), null)
  assert.equal(portraits.playerPortrait('constructor'), null)
})
