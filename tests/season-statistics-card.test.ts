import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CompetitionId, Fixture } from '../lib/types'

const { LanguageProvider } = require('../components/language-provider') as typeof import('../components/language-provider')
const { SeasonStatisticsCard } = require('../components/season-statistics-card') as typeof import('../components/season-statistics-card')
const dataset = require('../data/fixtures.json') as { fixtures: Fixture[] }

function render(initialPage = 0, competition: CompetitionId | 'ALL' = 'ALL') {
  return renderWithFixtures(dataset.fixtures, initialPage, competition)
}

function renderWithFixtures(
  fixtures: Fixture[],
  initialPage = 0,
  competition: CompetitionId | 'ALL' = 'ALL',
) {
  return renderToStaticMarkup(
    createElement(
      LanguageProvider,
      null,
      createElement(SeasonStatisticsCard, {
        fixtures,
        competition,
        initialPage,
      }),
    ),
  )
}

function count(markup: string, pattern: RegExp): number {
  return markup.match(pattern)?.length ?? 0
}

function activePage(markup: string): string | null {
  return markup.match(/data-season-stats-page="([^"]+)"[^>]*data-active="true"/)?.[1] ?? null
}

function pageSlice(markup: string, page: string): string {
  const start = markup.indexOf(`data-season-stats-page="${page}"`)
  if (start < 0) return ''
  const next = markup.indexOf('data-season-stats-page="', start + 1)
  return markup.slice(start, next < 0 ? undefined : next)
}

test('the card renders three pages, one tablist and exactly one active page', () => {
  const markup = render(0)

  assert.equal(count(markup, /role="tabpanel"/g), 3)
  assert.equal(count(markup, /role="tab"/g), 3)
  assert.equal(count(markup, /role="tablist"/g), 1)
  assert.equal(count(markup, /aria-selected="true"/g), 1)
  assert.equal(count(markup, /data-active="true"/g), 1)
  assert.equal(count(markup, /data-active="false"/g), 2)
  assert.equal(activePage(markup), 'scorers')
})

test('all three page states render the expected content', () => {
  const scorers = render(0)
  assert.equal(activePage(scorers), 'scorers')
  assert.match(scorers, /translateX\(-0%\)/)
  assert.match(pageSlice(scorers, 'scorers'), /Top Scorers/)

  const goals = render(1)
  assert.equal(activePage(goals), 'goals')
  assert.match(goals, /translateX\(-100%\)/)
  assert.match(pageSlice(goals, 'goals'), />GF</)
  assert.match(pageSlice(goals, 'goals'), />GA</)

  const results = render(2)
  assert.equal(activePage(results), 'results')
  assert.match(results, /translateX\(-200%\)/)
  assert.match(pageSlice(results, 'results'), /Wins 16, draws 1, losses 5/)
})

test('the goals page uses a shared bar scale and shows goal difference', () => {
  const goals = pageSlice(render(1), 'goals')

  assert.match(goals, /Goal Difference/)
  assert.match(goals, /\+22/)
  assert.match(goals, />42</)
  assert.match(goals, />20</)
  assert.match(goals, /width:100%/)
  assert.match(goals, /width:47\.619/)
})

test('zero-goal competitions keep the bars safe and the difference honest', () => {
  const goals = pageSlice(render(1, 'PI'), 'goals')

  assert.match(goals, /Goal Difference/)
  assert.equal(count(goals, /width:0%/g), 2)
  assert.doesNotMatch(goals, /\+0/)
})

test('the server-rendered card exposes final animation values, never a partial count', () => {
  const scorers = pageSlice(render(0), 'scorers')
  for (const goal of ['>10<', '>8<', '>4<', '>2<']) {
    assert.match(scorers, new RegExp(goal))
  }

  const goals = pageSlice(render(1), 'goals')
  assert.match(goals, />42</)
  assert.match(goals, />20</)
  assert.match(goals, /\+22/)

  const results = pageSlice(render(2), 'results')
  for (const value of ['>16<', '>1<', '>5<']) {
    assert.match(results, new RegExp(value))
  }
  assert.match(results, /width:72\.727/)
  assert.match(results, /width:4\.545/)
  assert.match(results, /width:22\.727/)
})

test('the top scorers page shows five aligned rows with local portraits', () => {
  const markup = render(0)
  const scorers = pageSlice(markup, 'scorers')

  assert.equal(count(scorers, /<li/g), 5)
  assert.equal(count(scorers, /<img/g), 5)
  assert.equal(count(scorers, /lucide-user-round/g), 0)
  assert.equal(count(scorers, /rounded-full/g) >= 5, true)

  for (const name of [
    'Balša Sekulic',
    'Luka Menalo',
    'Mariano Peralta',
    'Uilliam Barros Pereira',
    'Adam Alis Setyano',
  ]) {
    assert.match(scorers, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }

  for (const id of [
    'balsa-sekulic',
    'luka-menalo',
    'mariano-peralta',
    'uilliam-barros-pereira',
    'adam-alis-setyano',
  ]) {
    assert.match(scorers, new RegExp(id))
  }
})

test('players without a portrait fall back to the UserRound icon', () => {
  const fixtures: Fixture[] = [
    {
      id: 'no-portraits',
      competition: 'SL',
      round: 'Test',
      date: '2026-12-01',
      kickoff: '19:00',
      kickoffConfirmed: true,
      opponent: 'Test FC',
      venueType: 'home',
      stadium: null,
      status: 'finished',
      score: { persib: 5, opponent: 0 },
      notes:
        "Goals: Athaya Zahran 10', Dedi Kusnandar 20', Ragnar Oratmangoen 30', Sandy Walsh 40', Unknown Trialist 50'.",
      source: { name: 'Test', url: 'https://example.test' },
      verifiedAt: '2026-12-01',
    },
  ]

  const scorers = pageSlice(renderWithFixtures(fixtures), 'scorers')
  assert.equal(count(scorers, /<li/g), 5)
  assert.equal(count(scorers, /<img/g), 0)
  assert.equal(count(scorers, /lucide-user-round/g), 5)
  assert.match(scorers, /Unknown Trialist/)
})

test('top scorer rows enter from alternating sides with a stagger', () => {
  const scorers = pageSlice(render(0), 'scorers')

  assert.equal(count(scorers, /season-row-enter-left/g), 3)
  assert.equal(count(scorers, /season-row-enter-right/g), 2)
  for (const delay of ['0ms', '70ms', '140ms', '210ms', '280ms']) {
    assert.match(scorers, new RegExp(`animation-delay:${delay}`))
  }
})

test('result cards rise one by one and entrances stay gated until in view', () => {
  const markup = render(2)
  const results = pageSlice(markup, 'results')

  assert.equal(count(results, /season-result-rise/g), 3)
  for (const delay of ['0ms', '90ms', '180ms']) {
    assert.match(results, new RegExp(`animation-delay:${delay}`))
  }

  // Server markup has no viewport information, so no entrance is enabled yet.
  assert.equal(count(markup, /data-season-enter="false"/g), 3)
  assert.equal(count(markup, /data-season-enter="true"/g), 0)
})

test('inactive pages are hidden and inert while the active page stays visible', () => {
  const markup = render(1)

  assert.equal(count(markup, /inert=""/g), 2)
  assert.equal(count(markup, /data-active="true"/g), 1)
  assert.equal(activePage(markup), 'goals')
})

test('the card keeps a fixed full-height, overflow-hidden layout with a bottom tablist', () => {
  const markup = render(0)
  const viewportIndex = markup.indexOf('data-season-stats-viewport')
  const navIndex = markup.indexOf('aria-label="Statistics pages"')

  assert.match(markup, /class="[^"]*h-full[^"]*min-h-0[^"]*flex-col[^"]*overflow-hidden/)
  assert.ok(viewportIndex > 0)
  assert.match(
    markup.slice(viewportIndex, viewportIndex + 240),
    /class="[^"]*min-h-0[^"]*overflow-hidden/,
  )
  assert.ok(navIndex > viewportIndex)
  assert.match(markup, /size-7 items-center justify-center rounded-full/)
})

test('statistics still follow the competition filter, independently of layout', () => {
  const all = render(0, 'ALL')
  assert.match(all, /Wins 16, draws 1, losses 5/)
  assert.match(pageSlice(all, 'goals'), />42</)
  assert.match(pageSlice(all, 'goals'), />20</)

  const superLeague = render(0, 'SL')
  assert.match(superLeague, /Super League/)
  assert.match(superLeague, /Wins 7, draws 1, losses 4/)
  assert.match(pageSlice(superLeague, 'goals'), />22</)
  assert.match(pageSlice(superLeague, 'goals'), />14</)
  assert.doesNotMatch(superLeague, /Wins 16, draws 1, losses 5/)

  const piala = render(0, 'PI')
  assert.match(piala, /Piala Indonesia/)
  assert.match(piala, /No completed matches yet/)
  assert.match(piala, /Wins 0, draws 0, losses 0/)
})
