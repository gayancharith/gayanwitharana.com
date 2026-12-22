import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRecipe } from './parse.mjs'
import { renderRecipePage } from './render.mjs'

test('shows a step check by ingredient name', () => {
  const source = `---\ntitle: Test\nserves: 2\ningredients:\n  - { id: honey, name: runny honey, amount: 2, unit: tsp }\n---\n## Make\n1. Add {honey}. [check honey]\n`
  const html = renderRecipePage(parseRecipe(source, 'test'))

  assert.match(html, /<span class="meta">Check you added: runny honey<\/span>/)
})
