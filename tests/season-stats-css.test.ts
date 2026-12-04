import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const css = readFileSync(path.join(process.cwd(), 'app', 'globals.css'), 'utf8')

test('season statistics entrance keyframes exist for rows and result cards', () => {
  assert.match(css, /@keyframes season-row-in-left\s*\{/)
  assert.match(css, /@keyframes season-row-in-right\s*\{/)
  assert.match(css, /@keyframes season-result-rise\s*\{/)
  assert.match(css, /\.season-row-enter-left\s*\{[\s\S]*?480ms/)
  assert.match(css, /\.season-row-enter-right\s*\{[\s\S]*?480ms/)
  assert.match(css, /\.season-result-rise\s*\{[\s\S]*?520ms/)
})

test('entrances only run while the panel enables data-season-enter', () => {
  assert.match(css, /\[data-season-enter='true'\] \.season-row-enter-left/)
  assert.match(css, /\[data-season-enter='true'\] \.season-row-enter-right/)
  assert.match(css, /\[data-season-enter='true'\] \.season-result-rise/)
  assert.doesNotMatch(css, /^\.season-row-enter-left\s*\{/m)
  assert.doesNotMatch(css, /^\.season-result-rise\s*\{/m)
})

test('reduced motion disables the entrance animations', () => {
  assert.match(
    css,
    /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.season-row-enter-left[\s\S]*?\.season-row-enter-right[\s\S]*?\.season-result-rise[\s\S]*?animation: none !important;/,
  )
})

test('printing never leaves entrance content hidden', () => {
  assert.match(
    css,
    /@media print \{[\s\S]*?\[data-season-enter\] \.season-row-enter-left[\s\S]*?animation: none !important;[\s\S]*?opacity: 1 !important;/,
  )
})
