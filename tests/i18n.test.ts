import assert from 'node:assert/strict'
import { test } from 'node:test'

const i18n = require('../lib/i18n') as typeof import('../lib/i18n')
const dictionaries = require('../lib/i18n/dictionaries') as typeof import('../lib/i18n/dictionaries')

function memoryStorage(seed?: string | null) {
  const values = new Map<string, string>()
  if (seed) values.set(i18n.LOCALE_STORAGE_KEY, seed)
  return {
    getItem(key: string) {
      return values.get(key) ?? null
    },
    setItem(key: string, value: string) {
      values.set(key, value)
    },
    values,
  }
}

test('English is the canonical default and invalid stored locales normalize to English', () => {
  assert.equal(i18n.DEFAULT_LOCALE, 'en')
  assert.equal(i18n.normalizeLocale(null), 'en')
  assert.equal(i18n.normalizeLocale('EN'), 'en')
  assert.equal(i18n.normalizeLocale('fr'), 'en')
  assert.equal(i18n.normalizeLocale(' ID '), 'id')
  assert.equal(i18n.readStoredLocale(memoryStorage('id')), 'id')
  assert.equal(i18n.readStoredLocale(memoryStorage('nonsense')), 'en')
})

test('locale preference is written to and read from storage without mutating other values', () => {
  const store = memoryStorage('en')
  i18n.writeStoredLocale('id', store)
  assert.equal(store.getItem(i18n.LOCALE_STORAGE_KEY), 'id')
  assert.equal(i18n.readStoredLocale(store), 'id')
  i18n.writeStoredLocale('invalid' as 'en', store)
  assert.equal(store.getItem(i18n.LOCALE_STORAGE_KEY), 'en')
  assert.equal(i18n.toggleLocale('en'), 'id')
  assert.equal(i18n.toggleLocale('id'), 'en')
})

test('dictionaries have identical key sets and missing keys fall back to meaningful English', () => {
  const enKeys = Object.keys(i18n.flattenDictionary(dictionaries.en)).sort()
  const idKeys = Object.keys(i18n.flattenDictionary(dictionaries.id)).sort()
  assert.deepEqual(idKeys, enKeys)

  assert.equal(i18n.t('en', 'common.matches'), 'Matches')
  assert.equal(i18n.t('id', 'common.matches'), 'Pertandingan')
  assert.equal(i18n.t('id', 'does.not.exist'), 'Exist')
  assert.equal(
    i18n.statisticRowLabel('id', { key: 'custom_metric', label: 'Custom metric' }),
    'Custom metric',
  )
  assert.equal(i18n.statisticGroupLabel('id', 'custom_group'), 'Custom Group')
})

test('formatMessage substitutes placeholders and leaves unknown placeholders intact', () => {
  assert.equal(
    i18n.formatMessage('{count} {noun} checked', { count: 3, noun: 'matches' }),
    '3 matches checked',
  )
  assert.equal(i18n.formatMessage('{count} matches', { noun: 'fixtures' }), '{count} matches')
})

test('known UI phrases translate both ways while unknown and API values stay unchanged', () => {
  assert.equal(i18n.localizeKnownText('id', 'Match Statistics'), 'Statistik Pertandingan')
  assert.equal(i18n.localizeKnownText('en', 'Statistik Pertandingan'), 'Match Statistics')
  assert.equal(
    i18n.localizeKnownText('id', 'Fixture data: network error'),
    'Data pertandingan: network error',
  )
  assert.equal(
    i18n.localizeKnownText('en', 'Admin sign-in required or session expired. Please sign in again.'),
    'Admin sign-in required or session expired. Please sign in again.',
  )
  assert.equal(
    i18n.localizeKnownText('id', 'Admin sign-in required or session expired. Please sign in again.'),
    'Masuk admin diperlukan atau sesi kedaluwarsa. Silakan masuk lagi.',
  )
  assert.equal(i18n.localizeKnownText('id', 'Persib Bandung'), 'Persib Bandung')
  assert.equal(i18n.localizeKnownText('id', 'finished'), 'finished')
  assert.equal(i18n.localizeKnownText('id', 'score'), 'skor')
})

test('result letters follow the active language', () => {
  assert.deepEqual(
    (['W', 'D', 'L'] as const).map((code) => i18n.resultLetter('en', code)),
    ['W', 'D', 'L'],
  )
  assert.deepEqual(
    (['W', 'D', 'L'] as const).map((code) => i18n.resultLetter('id', code)),
    ['M', 'S', 'K'],
  )
  assert.equal(i18n.resultName('id', 'W'), 'Menang')
})
