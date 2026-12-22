const FRACTIONS = new Map([
  [0.25, '¼'],
  [0.33, '⅓'],
  [0.5, '½'],
  [0.67, '⅔'],
  [0.75, '¾']
])

export function formatAmount(amount) {
  const whole = Math.floor(amount)
  const fraction = FRACTIONS.get(Math.round((amount - whole) * 100) / 100)
  if (fraction) return whole > 0 ? `${whole}${fraction}` : fraction
  return String(amount)
}

export function formatDuration(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours && `${hours} hr`, minutes && `${minutes} min`, seconds && `${seconds} sec`]
    .filter(Boolean)
    .join(' ')
}

export function ingredientLine({ name, amount, unit }) {
  return [amount !== undefined && formatAmount(amount), unit, name].filter(Boolean).join(' ')
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function toSchemaOrg(recipe) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: recipe.title,
    recipeYield: `${recipe.serves} servings`,
    recipeIngredient: recipe.ingredients.map(ingredientLine),
    recipeInstructions: recipe.sections.map((section) => ({
      '@type': 'HowToSection',
      name: section.title,
      itemListElement: section.steps.map((step) => ({ '@type': 'HowToStep', text: step.text }))
    }))
  }
}

function jsonForScriptTag(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c')
}

const STYLE = `
      :root {
        --background: #ffffff;
        --surface: #f6f7f9;
        --text: #111827;
        --muted: #4b5563;
        --border: #e5e7eb;
        --accent: #b45309;
        --link: #1d4ed8;
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --background: #0f1115;
          --surface: #171a21;
          --text: #f3f4f6;
          --muted: #9ca3af;
          --border: #2a2f3a;
          --accent: #fbbf24;
          --link: #93c5fd;
        }
      }
      body {
        margin: 0;
        background: var(--background);
        color: var(--text);
        font: 16px/1.6 -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif;
      }
      main {
        max-width: 680px;
        margin: 0 auto;
        padding: 32px 20px 64px;
      }
      h1 {
        font-size: 32px;
        letter-spacing: -0.6px;
        margin: 0 0 4px;
      }
      h2 {
        font-size: 13px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--accent);
        margin: 36px 0 8px;
      }
      a {
        color: var(--link);
      }
      .muted {
        color: var(--muted);
        margin: 0;
      }
      ul.ingredients {
        padding-left: 20px;
      }
      ol.steps {
        padding-left: 20px;
      }
      ol.steps li {
        margin-bottom: 14px;
      }
      .meta {
        display: block;
        color: var(--muted);
        font-size: 15px;
      }
      .recipes {
        list-style: none;
        padding: 0;
        display: grid;
        gap: 12px;
      }
      .recipes a {
        display: block;
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 16px;
        padding: 16px 20px;
        color: var(--text);
        text-decoration: none;
      }`

function page({ title, description, body, head = '' }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />${head}
    <style>${STYLE}
    </style>
  </head>
  <body>
    <main>
${body}
    </main>
  </body>
</html>
`
}

function renderStep(step, ingredientNames) {
  const checkedNames = step.checks.map((id) => ingredientNames.get(id))
  const notes = [
    step.timerSeconds !== undefined && `Timer: ${formatDuration(step.timerSeconds)}`,
    checkedNames.length > 0 && `Check you added: ${escapeHtml(checkedNames.join(', '))}`,
    step.cue && `Look for: ${escapeHtml(step.cue)}`
  ].filter(Boolean)
  const noteHtml = notes.map((note) => `<span class="meta">${note}</span>`).join('')
  return `          <li>${escapeHtml(step.text)}${noteHtml}</li>`
}

export function renderRecipePage(recipe) {
  const ingredientNames = new Map(recipe.ingredients.map(({ id, name }) => [id, name]))
  const ingredients = recipe.ingredients
    .map((ingredient) => `        <li>${escapeHtml(ingredientLine(ingredient))}</li>`)
    .join('\n')
  const sections = recipe.sections
    .map(
      (section) => `      <h2>${escapeHtml(section.title)}</h2>
      <ol class="steps" start="${section.steps[0].number}">
${section.steps.map((step) => renderStep(step, ingredientNames)).join('\n')}
      </ol>`
    )
    .join('\n')

  return page({
    title: `${recipe.title} · Recipes`,
    description: `${recipe.title}, serves ${recipe.serves}.`,
    head: `\n    <script type="application/ld+json">${jsonForScriptTag(toSchemaOrg(recipe))}</script>`,
    body: `      <p class="muted"><a href="./">All recipes</a></p>
      <h1>${escapeHtml(recipe.title)}</h1>
      <p class="muted">Serves ${recipe.serves}</p>
      <h2>Ingredients</h2>
      <ul class="ingredients">
${ingredients}
      </ul>
${sections}`
  })
}

export function renderIndexPage(recipes) {
  const items = recipes
    .map(
      (recipe) =>
        `        <li><a href="${recipe.slug}">${escapeHtml(recipe.title)}<span class="meta">Serves ${recipe.serves}</span></a></li>`
    )
    .join('\n')
  return page({
    title: 'Recipes · Gayan Witharana',
    description: 'Recipes I cook at home.',
    body: `      <p class="muted"><a href="/">Home</a></p>
      <h1>Recipes</h1>
      <p class="muted">Recipes I cook at home.</p>
      <ul class="recipes">
${items}
      </ul>`
  })
}
