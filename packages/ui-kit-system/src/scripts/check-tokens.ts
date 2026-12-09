import {readFileSync} from 'node:fs'
import {generatedOutputs} from './generated-outputs.ts'
import {SKIN_SCHEME_ANCHORS, SKIN_SHADOW_ANCHORS, TEXT_STEP_DOCS} from '../skin-contract.ts'
import {DERIVED_COLOR_TOKENS, LEGACY_TOKENS} from '../derived-tokens.ts'
import manifest from '../token-manifest.json' with {type: 'json'}

const DECLARED_NAME = /(?<![\w-])--(chat-[\w-]+)\s*:/g

function committed(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

function declaredNames(css: string): Set<string> {
  return new Set(Array.from(css.matchAll(DECLARED_NAME), (match) => match[1] ?? ''))
}

function listSection(title: string, lines: string[]): string[] {
  return lines.length === 0 ? [] : [`  ${title}`, ...lines]
}

function manifestErrors(tokensCss: string): string[] {
  const legacy = new Set(Object.keys(LEGACY_TOKENS))
  const known = new Set([...manifest.color, ...manifest.other])
  const unlisted = [...declaredNames(tokensCss)].filter((name) => !legacy.has(name) && !known.has(name))
  const expectedColors = new Set<string>([
    ...SKIN_SCHEME_ANCHORS,
    ...SKIN_SHADOW_ANCHORS,
    ...Object.keys(DERIVED_COLOR_TOKENS),
    ...Object.keys(TEXT_STEP_DOCS),
  ])
  const listedColors = new Set(manifest.color)
  const missingColors = [...expectedColors].filter((name) => !listedColors.has(name))
  const extraColors = [...listedColors].filter((name) => !expectedColors.has(name))
  return [
    ...listSection(
      'Declared --chat-* names not in the manifest (color + other):',
      unlisted.toSorted().map((name) => `    - not in manifest: ${name}`),
    ),
    ...listSection(
      'The manifest color list differs from the skin anchors, the derived color tokens and the text steps:',
      [
        ...missingColors.toSorted().map((name) => `    - missing: ${name}`),
        ...extraColors.toSorted().map((name) => `    - extra: ${name}`),
      ],
    ),
  ]
}

const outputs = generatedOutputs()
const drifted = outputs.filter((output) => committed(output.path) !== output.content)
const tokensCss = outputs.find((output) => output.label.endsWith('tokens.css'))?.content ?? ''
const errors = manifestErrors(tokensCss)

if (errors.length > 0) {
  console.error(
    `The token manifest packages/ui-kit-system/src/token-manifest.json is out of step:\n${errors.join('\n')}`,
  )
}

if (drifted.length > 0) {
  const list = drifted.map((output) => `  - ${output.label}`).join('\n')
  console.error(
    `Generated token outputs are out of date:\n${list}\n\nRun \`pnpm --filter @conciv/ui-kit-system gen:tokens\` and commit the result.`,
  )
}

if (errors.length > 0 || drifted.length > 0) process.exit(1)

console.log(`Generated token outputs are up to date (${outputs.length} files).`)
