import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {generatedOutputs} from './generated-outputs.ts'
import {SKIN_SCHEME_ANCHORS} from '../skin-contract.ts'
import {DERIVED_COLOR_TOKENS, LEGACY_TOKENS} from '../derived-tokens.ts'
import manifest from '../token-manifest.json' with {type: 'json'}

const CHAT_TOKENS_CSS = fileURLToPath(new URL('../../../ui-kit-chat/src/theme/tokens.css', import.meta.url))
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

function setDifference(expected: Iterable<string>, actual: Iterable<string>): {missing: string[]; extra: string[]} {
  const expectedSet = new Set(expected)
  const actualSet = new Set(actual)
  return {
    missing: [...expectedSet].filter((name) => !actualSet.has(name)).toSorted(),
    extra: [...actualSet].filter((name) => !expectedSet.has(name)).toSorted(),
  }
}

function describeDifference(title: string, difference: {missing: string[]; extra: string[]}): string[] {
  if (difference.missing.length === 0 && difference.extra.length === 0) return []
  const missing = difference.missing.map((name) => `    - missing: ${name}`)
  const extra = difference.extra.map((name) => `    - extra: ${name}`)
  return [`  ${title}`, ...missing, ...extra]
}

function manifestErrors(tokensCss: string): string[] {
  const legacy = new Set(Object.keys(LEGACY_TOKENS))
  const declared = [...declaredNames(tokensCss), ...declaredNames(committed(CHAT_TOKENS_CSS) ?? '')]
  const declaredCurrent = declared.filter((name) => !legacy.has(name))
  const colorSet = [...SKIN_SCHEME_ANCHORS, ...Object.keys(DERIVED_COLOR_TOKENS)]
  return [
    ...describeDifference(
      'Declared --chat-* names differ from the manifest (color + other):',
      setDifference([...manifest.color, ...manifest.other], declaredCurrent),
    ),
    ...describeDifference(
      'The manifest color list differs from the skin anchors plus the derived color tokens:',
      setDifference(colorSet, manifest.color),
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
