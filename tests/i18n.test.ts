import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'

const i18n = require('../lib/i18n') as typeof import('../lib/i18n')
const dictionaries = require('../lib/i18n/dictionaries') as typeof import('../lib/i18n/dictionaries')
const { languageInitScript } = require('../components/language-provider') as typeof import('../components/language-provider')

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

function runLanguageInitScript(seed?: string | null) {
  const storage = memoryStorage(seed)
  const documentState = {
    documentElement: { lang: 'en', dataset: { lang: 'en' } as Record<string, string> },
    title: dictionaries.en.meta.documentTitle,
  }
  const context = vm.createContext({
    localStorage: storage,
    document: documentState,
  })
  vm.runInContext(languageInitScript, context)
  return documentState
}

test('English is the canonical default and invalid stored locales normalize to English', () => {
  assert.equal(i18n.DEFAULT_LOCALE, 'en')
  assert.equal(i18n.normalizeLocale(null), 'en')
  assert.equal(i18n.normalizeLocale('EN'), 'en')
  assert.equal(i18n.normalizeLocale('fr'), 'en')
  assert.equal(i18n.normalizeLocale(' ID '), 'id')
  assert.equal(i18n.normalizeLocale('su'), 'su')
  assert.equal(i18n.readStoredLocale(memoryStorage('id')), 'id')
  assert.equal(i18n.readStoredLocale(memoryStorage('su')), 'su')
  assert.equal(i18n.readStoredLocale(memoryStorage('nonsense')), 'en')
})

test('locale preference is written to and read from storage without mutating other values', () => {
  const store = memoryStorage('en')
  i18n.writeStoredLocale('id', store)
  assert.equal(store.getItem(i18n.LOCALE_STORAGE_KEY), 'id')
  assert.equal(i18n.readStoredLocale(store), 'id')
  i18n.writeStoredLocale('su', store)
  assert.equal(i18n.readStoredLocale(store), 'su')
  i18n.writeStoredLocale('invalid' as 'en', store)
  assert.equal(store.getItem(i18n.LOCALE_STORAGE_KEY), 'en')
  assert.equal(i18n.toggleLocale('en'), 'id')
  assert.equal(i18n.toggleLocale('id'), 'su')
  assert.equal(i18n.toggleLocale('su'), 'en')
})

test('language init script restores EN, ID, and SU before first paint and falls back consistently', () => {
  const enDoc = runLanguageInitScript('en')
  assert.equal(enDoc.documentElement.lang, 'en')
  assert.equal(enDoc.documentElement.dataset.lang, 'en')
  assert.equal(enDoc.title, dictionaries.en.meta.documentTitle)

  const idDoc = runLanguageInitScript('id')
  assert.equal(idDoc.documentElement.lang, 'id')
  assert.equal(idDoc.documentElement.dataset.lang, 'id')
  assert.equal(idDoc.title, dictionaries.id.meta.documentTitle)

  const suDoc = runLanguageInitScript('su')
  assert.equal(suDoc.documentElement.lang, 'su')
  assert.equal(suDoc.documentElement.dataset.lang, 'su')
  assert.equal(suDoc.title, dictionaries.su.meta.documentTitle)

  const invalidDoc = runLanguageInitScript('nonsense')
  assert.equal(invalidDoc.documentElement.lang, 'en')
  assert.equal(invalidDoc.documentElement.dataset.lang, 'en')
  assert.equal(invalidDoc.title, dictionaries.en.meta.documentTitle)
})

test('dictionaries have identical key sets and missing keys fall back to meaningful English', () => {
  const enKeys = Object.keys(i18n.flattenDictionary(dictionaries.en)).sort()
  const idKeys = Object.keys(i18n.flattenDictionary(dictionaries.id)).sort()
  const suKeys = Object.keys(i18n.flattenDictionary(dictionaries.su)).sort()
  assert.deepEqual(idKeys, enKeys)
  assert.deepEqual(suKeys, enKeys)

  assert.equal(i18n.t('en', 'common.matches'), 'Matches')
  assert.equal(i18n.t('id', 'common.matches'), 'Pertandingan')
  assert.equal(i18n.t('su', 'common.matches'), 'Patandingan')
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
  assert.deepEqual(
    (['W', 'D', 'L'] as const).map((code) => i18n.resultLetter('su', code)),
    ['M', 'S', 'É'],
  )
  assert.equal(i18n.resultName('id', 'W'), 'Menang')
  assert.equal(i18n.resultName('su', 'W'), 'Meunang')
})
