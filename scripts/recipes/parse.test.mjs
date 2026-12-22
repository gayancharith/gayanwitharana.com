import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { SOURCE_DIR } from './build.mjs'
import { parseDuration, parseRecipe, RecipeError } from './parse.mjs'

function recipe(body, ingredients = "  - { id: salt, name: salt, amount: 1, unit: tsp }") {
  return `---\ntitle: Test\nserves: 2\ningredients:\n${ingredients}\n---\n${body}\n`
}

function problemsOf(source) {
  try {
    parseRecipe(source, 'test')
  } catch (error) {
    if (error instanceof RecipeError) return error.problems
    throw error
  }
  assert.fail('expected the recipe to be rejected')
}

test('parses the dhal recipe with linked ingredients, timers, checks and cues', async () => {
  const dhal = parseRecipe(await readFile(join(SOURCE_DIR, 'red-lentil-dhal.md'), 'utf8'), 'red-lentil-dhal')
  const steps = dhal.sections.flatMap((section) => section.steps)
  const simmer = steps[2]

  assert.equal(dhal.serves, 4)
  assert.deepEqual(dhal.sections.map((section) => section.title), ['Prep', 'Cook'])
  assert.equal(simmer.text, 'Simmer red lentils with water, ground turmeric and salt, half covered.')
  assert.deepEqual(simmer.ingredientIds, ['lentils', 'water', 'turmeric', 'salt'])
  assert.equal(simmer.timerSeconds, 1200)
  assert.deepEqual(simmer.checks, ['salt'])
  assert.equal(simmer.cue, 'the lentils collapse when stirred.')
})

test('accepts a cue written on the same line as the step', () => {
  const parsed = parseRecipe(recipe('## Cook\n1. Add {salt}. Cue: it dissolves.'), 'test')
  assert.equal(parsed.sections[0].steps[0].text, 'Add salt.')
  assert.equal(parsed.sections[0].steps[0].cue, 'it dissolves.')
})

test('rejects a step that uses an unknown ingredient', () => {
  assert.deepEqual(problemsOf(recipe('## Cook\n1. Add {salt} and {pepper}.')), ['step 1 uses unknown ingredient {pepper}'])
})

test('rejects an ingredient that no step uses', () => {
  const ingredients = '  - { id: salt, name: salt }\n  - { id: pepper, name: pepper }'
  assert.deepEqual(problemsOf(recipe('## Cook\n1. Add {salt}.', ingredients)), ['ingredient "pepper" is never used in a step'])
})

test('rejects a check for an ingredient that is not in that step', () => {
  const ingredients = '  - { id: salt, name: salt }\n  - { id: oil, name: oil }'
  assert.deepEqual(problemsOf(recipe('## Cook\n1. Add {salt}.\n2. Add {oil}. [check salt]', ingredients)), [
    'step 2 checks "salt", which is not an ingredient used in that step'
  ])
})

test('rejects bad timers, unknown tags and wrong step numbers', () => {
  assert.deepEqual(problemsOf(recipe('## Cook\n1. Add {salt}. [timer soon]\n3. Stir {salt}. [note hot]')), [
    'step 1 has an invalid timer "soon" (use e.g. 20m, 1h30m, 45s)',
    'line 3 of the steps: step 3 should be numbered 2',
    'step 2 has an unknown tag [note]'
  ])
})

test('rejects duplicate ids, units without amounts and missing title', () => {
  const source = '---\nserves: 2\ningredients:\n  - { id: salt, name: salt, unit: tsp }\n  - { id: salt, name: sea salt }\n---\n## Cook\n1. Add {salt}.\n'
  assert.deepEqual(problemsOf(source), [
    'title is required',
    'ingredient "salt" has a unit but no amount',
    'ingredient id "salt" is used twice'
  ])
})

test('rejects stray lines that are not steps', () => {
  assert.deepEqual(problemsOf(recipe('## Cook\n1. Add {salt}.\nThen serve.')), [
    'line 3 of the steps is not a heading, a numbered step or an indented "Cue:" line: "Then serve."'
  ])
})

test('parses durations', () => {
  assert.equal(parseDuration('20m'), 1200)
  assert.equal(parseDuration('1h30m'), 5400)
  assert.equal(parseDuration('45s'), 45)
  assert.equal(parseDuration('0m'), null)
  assert.equal(parseDuration(''), null)
  assert.equal(parseDuration('20 minutes'), null)
})
