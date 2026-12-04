import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CompetitionId } from '../lib/types'

const fixtures = require('../lib/fixtures') as typeof import('../lib/fixtures')
const competitions = require('../lib/competitions') as typeof import('../lib/competitions')
const { Calendar } = require('../components/calendar') as typeof import('../components/calendar')
const { LanguageProvider } = require('../components/language-provider') as typeof import('../components/language-provider')

test('the season month count stays dynamic', () => {
  assert.equal(fixtures.seasonMonths('2026-08', '2027-06').length, 11)
  assert.equal(fixtures.seasonMonths('2026-08', '2027-05').length, 10)
  assert.deepEqual(fixtures.seasonMonths('2026-11', '2027-01'), ['2026-11', '2026-12', '2027-01'])
})

test('every season month matrix has six week rows and 42 cells', () => {
  for (const month of fixtures.seasonMonths('2026-08', '2027-06')) {
    const rows = fixtures.monthMatrix(month)
    assert.equal(rows.length, 6, `${month} should have six rows`)
    assert.equal(rows.flat().length, 42, `${month} should have 42 cells`)
    assert.ok(rows.every((row) => row.length === 7), `${month} rows should have seven days`)
  }
})

test('mobile carousel cards stretch together instead of keeping intrinsic heights', () => {
  const markup = renderToStaticMarkup(
    createElement(
      LanguageProvider,
      null,
      createElement(Calendar, {
        months: ['2026-08', '2026-09'],
        fixtures: [],
        todayKey: '2026-12-04',
        focusMonth: '2026-08',
        mode: 'season',
        onSelect: () => {},
        leading: createElement('div', { 'data-leading': 'true' }, 'statistics'),
      }),
    ),
  )
  const wrappers = [...markup.matchAll(/class="([^"]*w-\[calc\(100vw-2rem\)\][^"]*)"/g)].map(
    (match) => match[1],
  )

  assert.equal(wrappers.length, 3, 'statistics card and two month cards share the carousel sizing')
  for (const classes of wrappers) {
    assert.ok(classes.includes('shrink-0'))
    // A percentage height on a flex item stops it stretching to the tallest
    // sibling on the mobile carousel, which made month cards differ in size.
    assert.ok(!classes.includes('h-full'), classes)
  }
})

test('competition filtering covers ALL and every competition id', () => {
  for (const competition of competitions.COMPETITIONS) {
    const matching = {
      id: `${competition.id}-1`,
      competition: competition.id,
    } as never
    assert.equal(fixtures.matchesCompetition(matching, competition.id), true)
    assert.equal(fixtures.matchesCompetition(matching, 'ALL'), true)
  }

  const ids = new Set<CompetitionId>(competitions.COMPETITIONS.map((c) => c.id))
  assert.deepEqual([...ids].sort(), ['ACC', 'ACL2', 'FR', 'ILC', 'PI', 'SL'])

  const sl = { id: 'sl-1', competition: 'SL' } as never
  assert.equal(fixtures.matchesCompetition(sl, 'ACL2'), false)
})
