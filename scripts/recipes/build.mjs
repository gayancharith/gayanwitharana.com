import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseRecipe, RecipeError } from './parse.mjs'
import { renderIndexPage, renderRecipePage } from './render.mjs'

const ROOT = join(import.meta.dirname, '..', '..')
export const SOURCE_DIR = join(ROOT, '_recipes')
export const OUTPUT_DIR = join(ROOT, 'recipes')

function toJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}

function shortHash(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

export async function readRecipes(sourceDir) {
  const files = (await readdir(sourceDir)).filter((file) => file.endsWith('.md')).sort()
  const recipes = []
  const errors = []
  for (const file of files) {
    const slug = file.slice(0, -'.md'.length)
    try {
      recipes.push(parseRecipe(await readFile(join(sourceDir, file), 'utf8'), slug))
    } catch (error) {
      if (!(error instanceof RecipeError)) throw error
      errors.push(error.message)
    }
  }
  return { recipes, errors }
}

export function renderOutputs(recipes) {
  const outputs = new Map()
  const index = []
  for (const recipe of recipes) {
    const json = toJson(recipe)
    outputs.set(`${recipe.slug}.json`, json)
    outputs.set(`${recipe.slug}.html`, renderRecipePage(recipe))
    index.push({ slug: recipe.slug, title: recipe.title, serves: recipe.serves, url: `/recipes/${recipe.slug}.json`, hash: shortHash(json) })
  }
  outputs.set('index.json', toJson({ schemaVersion: 1, recipes: index }))
  outputs.set('index.html', renderIndexPage(recipes))
  return outputs
}

async function readExisting(outputDir) {
  const existing = new Map()
  const files = await readdir(outputDir).catch(() => [])
  for (const file of files) existing.set(file, await readFile(join(outputDir, file), 'utf8'))
  return existing
}

function staleFiles(outputs, existing) {
  const changed = [...outputs].filter(([file, content]) => existing.get(file) !== content).map(([file]) => file)
  const removed = [...existing.keys()].filter((file) => !outputs.has(file))
  return { changed, removed }
}

async function main() {
  const checkOnly = process.argv.includes('--check')
  const { recipes, errors } = await readRecipes(SOURCE_DIR)
  if (errors.length > 0) {
    console.error(`Recipe errors:\n${errors.join('\n')}`)
    process.exit(1)
  }

  const outputs = renderOutputs(recipes)
  const { changed, removed } = staleFiles(outputs, await readExisting(OUTPUT_DIR))

  if (checkOnly) {
    if (changed.length + removed.length > 0) {
      console.error(`recipes/ is out of date. Run npm run build:recipes and commit.\n  changed: ${changed.join(', ') || 'none'}\n  removed: ${removed.join(', ') || 'none'}`)
      process.exit(1)
    }
    console.log(`${recipes.length} recipe(s) valid and up to date`)
    return
  }

  await mkdir(OUTPUT_DIR, { recursive: true })
  for (const file of changed) await writeFile(join(OUTPUT_DIR, file), outputs.get(file))
  for (const file of removed) await rm(join(OUTPUT_DIR, file))
  console.log(`Built ${recipes.length} recipe(s): ${changed.length} written, ${removed.length} removed`)
}

if (import.meta.main) await main()
