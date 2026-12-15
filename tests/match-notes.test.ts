import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Fixture } from '../lib/types'

const notes = require('../lib/match-notes') as typeof import('../lib/match-notes')
const { MatchNotes } = require('../components/match-notes') as typeof import('../components/match-notes')

function fixture(overrides: Partial<Fixture> = {}): Fixture {
  return {
    id: 'acl-05',
    competition: 'ACL2',
    round: 'Group E · Matchday 5',
    date: '2026-11-25',
    kickoff: '19:15',
    kickoffConfirmed: false,
    opponent: 'FC Seoul',
    venueType: 'home',
    stadium: 'Stadion Gelora Bandung Lautan Api',
    status: 'finished',
    score: { persib: 3, opponent: 1 },
    source: { name: 'AFC', url: 'https://example.test' },
    verifiedAt: '2026-11-26',
    ...overrides,
  }
}

function render(target: Fixture, locale: 'en' | 'id' | 'su' = 'en'): string {
  return renderToStaticMarkup(createElement(MatchNotes, { fixture: target, locale }))
}

const SEOUL_NOTES =
  "Goals: Mariano Peralta 6', Leonardo Ruiz 37' (Seoul), Luka Menalo 41', Beckham Putra 78'. Secured top spot in Group E."

const PSS_NOTES =
  "Goals: Luka Menalo 31' (pen), Balsa Sekulic 39', Cleberson Martins De Souza 45' (PSS Sleman), Gustavo Henrique Barbosa Freire 45' (pen, PSS Sleman), Patricio Martin Matricardi 69', Beckham Putra Nugraha 90'."

test('Persib vs FC Seoul splits four goals from the achievement sentence', () => {
  const parsed = notes.parseMatchNotes(SEOUL_NOTES, fixture())

  assert.equal(parsed.goalCount, 4)
  assert.deepEqual(
    parsed.goals.map((goal) => [goal.minute, goal.playerName, goal.teamLabel]),
    [
      ["06'", 'Mariano Peralta', 'Persib'],
      ["37'", 'Leonardo Ruiz', 'FC Seoul'],
      ["41'", 'Luka Menalo', 'Persib'],
      ["78'", 'Beckham Putra', 'Persib'],
    ],
  )
  assert.deepEqual(parsed.achievements, [
    {
      text: 'Secured top spot in Group E.',
      group: 'E',
      badge: 'qualified',
    },
  ])
  assert.deepEqual(parsed.general, [])
})

test('Persib vs PSS Sleman keeps six goals with opponent tags and penalty markers', () => {
  const parsed = notes.parseMatchNotes(PSS_NOTES, fixture({ opponent: 'PSS Sleman' }))

  assert.equal(parsed.goalCount, 6)
  assert.equal(parsed.goals.length, 6)
  assert.equal(parsed.goals[0].penalty, true)
  assert.equal(parsed.goals[0].team, 'persib')
  assert.equal(parsed.goals[2].teamLabel, 'PSS Sleman')
  assert.equal(parsed.goals[2].team, 'opponent')
  assert.equal(parsed.goals[3].penalty, true)
  assert.equal(parsed.goals[3].teamLabel, 'PSS Sleman')
  assert.equal(parsed.achievements.length, 0)
})

test('goals-only notes produce rows without achievements or general text', () => {
  const parsed = notes.parseMatchNotes("Goals: Mariano Peralta 89'.", fixture())

  assert.equal(parsed.goalCount, 1)
  assert.equal(parsed.goals[0].minute, "89'")
  assert.deepEqual(parsed.achievements, [])
  assert.deepEqual(parsed.general, [])
})

test('achievement-only notes are detected without a goals section', () => {
  const parsed = notes.parseMatchNotes('Result secured Round of 16 qualification.', fixture())

  assert.equal(parsed.goals.length, 0)
  assert.equal(parsed.goalCount, null)
  assert.equal(parsed.achievements.length, 1)
  assert.equal(parsed.achievements[0].badge, 'qualified')
  assert.deepEqual(parsed.general, [])
})

test('general notes without goals stay in the fallback', () => {
  const parsed = notes.parseMatchNotes(
    'Only if Persib progress from the Round of 16.',
    fixture(),
  )

  assert.equal(parsed.goals.length, 0)
  assert.equal(parsed.achievements.length, 0)
  assert.deepEqual(parsed.general, ['Only if Persib progress from the Round of 16.'])
})

test('unknown text mixed with recognised goal entries is preserved, not attributed', () => {
  const parsed = notes.parseMatchNotes(
    "Goals: Luka Menalo 12', Unknown Trialist. Secured top spot in Group E.",
    fixture(),
  )

  assert.equal(parsed.goals.length, 0)
  assert.equal(parsed.goalCount, null)
  assert.ok(parsed.general.includes("Goals: Luka Menalo 12', Unknown Trialist."))
  assert.equal(parsed.achievements.length, 1)
})

test('accented and long player names are preserved exactly', () => {
  const parsed = notes.parseMatchNotes(
    "Goals: Balša Sekulic 12', Gabriel Donatien Mutombo Kupa 48', Júlio César 71'.",
    fixture(),
  )

  assert.equal(parsed.goalCount, 3)
  assert.deepEqual(
    parsed.goals.map((goal) => goal.playerName),
    ['Balša Sekulic', 'Gabriel Donatien Mutombo Kupa', 'Júlio César'],
  )
})

test('missing or malformed goal minutes fall back to the original sentence', () => {
  const noMinute = notes.parseMatchNotes('Goals: Luka Menalo .', fixture())
  assert.equal(noMinute.goals.length, 0)
  assert.equal(noMinute.goalCount, null)
  assert.deepEqual(noMinute.general, ['Goals: Luka Menalo .'])

  const partialBrace = notes.parseMatchNotes("Goals: Luka Menalo (2) 36'.", fixture())
  assert.equal(partialBrace.goals.length, 0)
  assert.equal(partialBrace.goalCount, null)
  assert.deepEqual(partialBrace.general, ["Goals: Luka Menalo (2) 36'."])
})

test('home and away fixtures resolve unannotated and annotated goals the same way', () => {
  const home = notes.parseMatchNotes(
    "Goals: Kodai Tanaka 7' (PSM Makassar), Patricio Martin Matricardi 48'.",
    fixture({ opponent: 'PSM Makassar', venueType: 'home' }),
  )
  assert.equal(home.goals[0].team, 'opponent')
  assert.equal(home.goals[0].teamLabel, 'PSM Makassar')
  assert.equal(home.goals[1].team, 'persib')

  const away = notes.parseMatchNotes(
    "Goals: Kodai Tanaka 7' (PSM Makassar), Patricio Martin Matricardi 48'.",
    fixture({ opponent: 'PSM Makassar', venueType: 'away' }),
  )
  assert.equal(away.goals[0].team, 'opponent')
  assert.equal(away.goals[1].team, 'persib')
})

test('empty or missing notes produce no sections', () => {
  for (const value of [undefined, null, '', '   ']) {
    assert.deepEqual(notes.parseMatchNotes(value, fixture()), {
      goals: [],
      goalCount: null,
      achievements: [],
      general: [],
    })
    assert.equal(renderToStaticMarkup(createElement(MatchNotes, { fixture: fixture({ notes: value ?? undefined }), locale: 'en' })), '')
  }
})

test('a brace expands into one row per minute and stoppage time is kept', () => {
  const parsed = notes.parseMatchNotes(
    "Goals: Balsa Sekulic (2) 47', 67', Berguinho 90+2'.",
    fixture(),
  )

  assert.deepEqual(
    parsed.goals.map((goal) => goal.minute),
    ["47'", "67'", "90+2'"],
  )
  assert.equal(parsed.goalCount, 3)
})

test('own goals show the annotated team and the OG marker', () => {
  const parsed = notes.parseMatchNotes(
    "Goals: Júlio César 71' (OG, Melbourne Victory), Luka Menalo 85'.",
    fixture({ opponent: 'Melbourne Victory' }),
  )

  assert.equal(parsed.goals[0].ownGoal, true)
  assert.equal(parsed.goals[0].team, 'opponent')
  assert.equal(parsed.goals[0].teamLabel, 'Melbourne Victory')
  assert.equal(parsed.goals[1].team, 'persib')
})

test('an unmapped annotation is shown as written instead of being guessed', () => {
  const parsed = notes.parseMatchNotes(
    "Goals: Some Player 12' (Unrelated Club).",
    fixture(),
  )

  assert.equal(parsed.goals[0].team, 'explicit')
  assert.equal(parsed.goals[0].teamLabel, 'Unrelated Club')
})

test('the renderer shows the structured goals, achievement and group in English', () => {
  const markup = render(fixture({ notes: SEOUL_NOTES }))

  assert.match(markup, /Goal Scorers/)
  assert.match(markup, /4 Goals/)
  assert.match(markup, /Mariano Peralta/)
  assert.match(markup, /FC Seoul/)
  assert.match(markup, /Group E/)
  assert.match(markup, /Qualified/)
  assert.match(markup, /Secured top spot in Group E\./)
  assert.doesNotMatch(markup, /More match notes/)
})

test('the renderer localises labels for Indonesian and Sundanese', () => {
  const target = fixture({ notes: SEOUL_NOTES })
  const indonesian = render(target, 'id')
  assert.match(indonesian, /Pencetak Gol/)
  assert.match(indonesian, /4 Gol/)
  assert.match(indonesian, /Grup E/)
  assert.match(indonesian, /Lolos/)
  assert.match(indonesian, /Mengamankan posisi teratas Grup E\./)

  const sundanese = render(target, 'su')
  assert.match(sundanese, /Panyitak Gol/)
  assert.match(sundanese, /4 Gol/)
  assert.match(sundanese, /Grup E/)
  assert.match(sundanese, /Lolos/)
})

test('the renderer keeps unrecognised notes visible and shows PEN/OG badges', () => {
  const general = render(fixture({ notes: 'Only if Persib progress from the Round of 16.' }))
  assert.match(general, /More match notes/)
  assert.match(general, /Only if Persib progress from the Round of 16\./)
  assert.doesNotMatch(general, /Goal Scorers/)

  const penalties = render(
    fixture({
      opponent: 'PSS Sleman',
      notes: "Goals: Luka Menalo 31' (pen), Júlio César 71' (OG, PSS Sleman).",
    }),
  )
  assert.match(penalties, /PEN/)
  assert.match(penalties, /OG/)
})

test('general notes are collapsed by default while goals and achievements stay visible', () => {
  const source =
    "Goals: Mariano Peralta 6'. Secured top spot in Group E. Dates and opponent to be confirmed by the AFC."
  const parsed = notes.parseMatchNotes(source, fixture())
  assert.deepEqual(parsed.achievements.map((item) => item.text), ['Secured top spot in Group E.'])
  assert.deepEqual(parsed.general, ['Dates and opponent to be confirmed by the AFC.'])

  const markup = render(fixture({ notes: source }))

  const details = markup.match(/<details[^>]*>/)?.[0] ?? ''
  assert.ok(details, 'general notes render inside a details element')
  assert.doesNotMatch(details, /\bopen\b/, 'details starts collapsed')
  assert.match(markup, /More match notes/)
  assert.ok(
    markup.indexOf('Goal Scorers') < markup.indexOf('<details'),
    'goal scorers are not hidden inside the collapsible notes',
  )
  assert.ok(
    markup.indexOf('Secured top spot in Group E.') < markup.indexOf('<details'),
    'achievements are not hidden inside the collapsible notes',
  )
  assert.match(markup, /Dates and opponent to be confirmed by the AFC\./)
})
