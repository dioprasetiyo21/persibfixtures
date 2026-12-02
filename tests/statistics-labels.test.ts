import assert from 'node:assert/strict'
import { test } from 'node:test'

const i18n = require('../lib/i18n') as typeof import('../lib/i18n')
const dictionaries = require('../lib/i18n/dictionaries') as typeof import('../lib/i18n/dictionaries')
const catalog = require('../lib/statistics/catalog') as typeof import('../lib/statistics/catalog')

test('statistic definitions keep canonical English labels and stable keys', () => {
  assert.equal(catalog.STAT_GROUPS.length, 4)
  assert.ok(catalog.STAT_DEFINITIONS.length >= 20)
  assert.equal(new Set(catalog.STAT_DEFINITIONS.map((row) => row.key)).size, catalog.STAT_DEFINITIONS.length)

  for (const group of catalog.STAT_GROUPS) {
    assert.equal(group.label, dictionaries.en.stats.groups[group.id])
    assert.equal(i18n.statisticGroupLabel('en', group.id), group.label)
    assert.equal(i18n.statisticGroupLabel('id', group.id), dictionaries.id.stats.groups[group.id])
  }

  for (const row of catalog.STAT_DEFINITIONS) {
    assert.equal(row.label, dictionaries.en.stats.rows[row.key as keyof typeof dictionaries.en.stats.rows])
    assert.equal(i18n.statisticRowLabel('en', row), row.label)
    assert.equal(
      i18n.statisticRowLabel('id', row),
      dictionaries.id.stats.rows[row.key as keyof typeof dictionaries.id.stats.rows],
    )
    assert.notEqual(i18n.statisticRowLabel('id', row), row.label)
  }
})

test('unknown statistic groups and rows fall back to meaningful English', () => {
  assert.equal(i18n.statisticGroupLabel('en', 'unknown_group'), 'Unknown Group')
  assert.equal(i18n.statisticGroupLabel('id', 'unknown_group'), 'Unknown Group')
  assert.equal(i18n.statisticRowLabel('en', { key: 'custom_metric' }), 'Custom Metric')
  assert.equal(i18n.statisticRowLabel('id', { key: 'custom_metric', label: 'Custom metric' }), 'Custom metric')
})
