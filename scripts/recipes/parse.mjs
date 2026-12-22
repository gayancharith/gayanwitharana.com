import { parse as parseYaml } from 'yaml'

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/
const SECTION_LINE = /^##\s+(.+)$/
const STEP_LINE = /^(\d+)\.\s+(.+)$/
const CUE_LINE = /^\s+Cue:\s*(.+)$/
const INLINE_CUE = /\s+Cue:\s*/
const TAG = /\[(\w+)\s+([^\]]+)\]/g
const INGREDIENT_REF = /\{([^}]*)\}/g
const ID = /^[a-z0-9-]+$/
const DURATION = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/
const INGREDIENT_KEYS = new Set(['id', 'name', 'amount', 'unit', 'staple'])

export class RecipeError extends Error {
  constructor(slug, problems) {
    super(`${slug}:\n  - ${problems.join('\n  - ')}`)
    this.problems = problems
  }
}

export function parseDuration(text) {
  const match = DURATION.exec(text.trim())
  if (!match || !text.trim()) return null
  const [, hours = 0, minutes = 0, seconds = 0] = match
  const total = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
  return total > 0 ? total : null
}

function parseIngredients(raw, problems) {
  if (!Array.isArray(raw) || raw.length === 0) {
    problems.push('ingredients must be a non-empty list')
    return []
  }
  const seen = new Set()
  return raw.flatMap((item, index) => {
    const where = `ingredient ${index + 1}`
    if (typeof item !== 'object' || item === null) {
      problems.push(`${where} must be an object`)
      return []
    }
    for (const key of Object.keys(item)) {
      if (!INGREDIENT_KEYS.has(key)) problems.push(`${where} has unknown key "${key}"`)
    }
    const { id, name, amount, unit, staple = false } = item
    if (typeof id !== 'string' || !ID.test(id)) {
      problems.push(`${where} needs an id of lowercase letters, digits and dashes`)
      return []
    }
    if (seen.has(id)) problems.push(`ingredient id "${id}" is used twice`)
    seen.add(id)
    if (typeof name !== 'string' || !name.trim()) problems.push(`ingredient "${id}" needs a name`)
    if (amount !== undefined && !(typeof amount === 'number' && amount > 0)) {
      problems.push(`ingredient "${id}" amount must be a positive number`)
    }
    if (unit !== undefined && (typeof unit !== 'string' || !unit.trim())) {
      problems.push(`ingredient "${id}" unit must be text`)
    }
    if (unit !== undefined && amount === undefined) {
      problems.push(`ingredient "${id}" has a unit but no amount`)
    }
    if (typeof staple !== 'boolean') problems.push(`ingredient "${id}" staple must be true or false`)
    return [{ id, name, ...(amount !== undefined && { amount }), ...(unit !== undefined && { unit }), staple }]
  })
}

function parseStep(number, rawText, ingredientsById, problems) {
  const where = `step ${number}`
  const [mainText, inlineCue] = rawText.split(INLINE_CUE, 2)
  let timerSeconds
  const checks = []

  const withoutTags = mainText.replace(TAG, (_, kind, value) => {
    if (kind === 'timer') {
      const seconds = parseDuration(value)
      if (seconds === null) problems.push(`${where} has an invalid timer "${value}" (use e.g. 20m, 1h30m, 45s)`)
      else if (timerSeconds !== undefined) problems.push(`${where} has more than one timer`)
      else timerSeconds = seconds
    } else if (kind === 'check') {
      checks.push(value.trim())
    } else {
      problems.push(`${where} has an unknown tag [${kind}]`)
    }
    return ''
  })

  const ingredientIds = []
  const text = withoutTags
    .replace(INGREDIENT_REF, (_, id) => {
      const ingredient = ingredientsById.get(id)
      if (!ingredient) {
        problems.push(`${where} uses unknown ingredient {${id}}`)
        return id
      }
      if (!ingredientIds.includes(id)) ingredientIds.push(id)
      return ingredient.name
    })
    .replace(/\s+/g, ' ')
    .trim()

  for (const id of checks) {
    if (!ingredientIds.includes(id)) {
      problems.push(`${where} checks "${id}", which is not an ingredient used in that step`)
    }
  }

  return {
    number,
    text,
    ingredientIds,
    ...(timerSeconds !== undefined && { timerSeconds }),
    checks,
    ...(inlineCue && { cue: inlineCue.trim() })
  }
}

function parseBody(body, ingredientsById, problems) {
  const sections = []
  let lastStep

  body.split('\n').forEach((line, index) => {
    const where = `line ${index + 1} of the steps`
    if (!line.trim()) return

    const section = SECTION_LINE.exec(line)
    if (section) {
      sections.push({ title: section[1].trim(), steps: [] })
      lastStep = undefined
      return
    }

    const step = STEP_LINE.exec(line)
    if (step) {
      const current = sections.at(-1)
      if (!current) {
        problems.push(`${where}: a step must come after a "## Section" heading`)
        return
      }
      const expected = sections.reduce((count, s) => count + s.steps.length, 0) + 1
      const number = Number(step[1])
      if (number !== expected) problems.push(`${where}: step ${number} should be numbered ${expected}`)
      lastStep = parseStep(expected, step[2], ingredientsById, problems)
      current.steps.push(lastStep)
      return
    }

    const cue = CUE_LINE.exec(line)
    if (cue && lastStep) {
      if (lastStep.cue) problems.push(`step ${lastStep.number} has more than one cue`)
      else lastStep.cue = cue[1].trim()
      return
    }

    problems.push(`${where} is not a heading, a numbered step or an indented "Cue:" line: "${line.trim()}"`)
  })

  for (const section of sections) {
    if (section.steps.length === 0) problems.push(`section "${section.title}" has no steps`)
  }
  if (sections.length === 0) problems.push('recipe has no steps')
  return sections
}

export function parseRecipe(source, slug) {
  const problems = []
  const match = FRONT_MATTER.exec(source.replace(/\r\n/g, '\n'))
  if (!match) throw new RecipeError(slug, ['file must start with a --- front matter block ---'])

  let meta
  try {
    meta = parseYaml(match[1]) ?? {}
  } catch (error) {
    throw new RecipeError(slug, [`front matter is not valid YAML: ${error.message}`])
  }

  if (typeof meta.title !== 'string' || !meta.title.trim()) problems.push('title is required')
  if (!Number.isInteger(meta.serves) || meta.serves < 1) problems.push('serves must be a whole number of 1 or more')

  const ingredients = parseIngredients(meta.ingredients, problems)
  const ingredientsById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]))
  const sections = parseBody(match[2], ingredientsById, problems)

  const used = new Set(sections.flatMap((section) => section.steps.flatMap((step) => step.ingredientIds)))
  for (const { id } of ingredients) {
    if (!used.has(id)) problems.push(`ingredient "${id}" is never used in a step`)
  }

  if (problems.length > 0) throw new RecipeError(slug, problems)
  return { schemaVersion: 1, slug, title: meta.title.trim(), serves: meta.serves, ingredients, sections }
}
