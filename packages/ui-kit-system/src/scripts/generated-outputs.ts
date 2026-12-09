import {fileURLToPath} from 'node:url'
import {renderPluginContractDoc, renderSkinContractDoc} from './contract-docs.ts'
import {anchorEntries, declarationBlock, renderSkinCss} from '../skin-contract.ts'
import {DERIVED_TOKENS, LEGACY_TOKENS} from '../derived-tokens.ts'
import {ALL_SKINS, BASE_SKIN} from './generated-skins.ts'

const SCHEME_RULES = ['.light {\n  color-scheme: light;\n}', '.dark {\n  color-scheme: dark;\n}'].join('\n\n')

function sharedEntries(): [string, string][] {
  const derived = Object.entries(DERIVED_TOKENS).map(([name, def]): [string, string] => [name, def.value])
  return [...derived, ...Object.entries(LEGACY_TOKENS)]
}

function renderBaseTokensCss(): string {
  const anchors = anchorEntries(BASE_SKIN).map(([name, value]): [string, string] => [name, value])
  const root = `:host,\n:root {\n  color-scheme: light dark;\n${declarationBlock([...anchors, ...sharedEntries()])}\n}`
  return `${root}\n\n${SCHEME_RULES}\n`
}

function renderTokensCss(): string {
  return [renderBaseTokensCss(), ...ALL_SKINS.map((skin) => renderSkinCss(skin, sharedEntries()))].join('\n')
}

export type GeneratedOutput = {path: string; label: string; content: string}

export function generatedOutputs(): GeneratedOutput[] {
  return [
    {
      path: fileURLToPath(new URL('../tokens.css', import.meta.url)),
      label: 'packages/ui-kit-system/src/tokens.css',
      content: renderTokensCss(),
    },
    {
      path: fileURLToPath(new URL('../../docs/skin-anchors.md', import.meta.url)),
      label: 'packages/ui-kit-system/docs/skin-anchors.md',
      content: renderSkinContractDoc(),
    },
    {
      path: fileURLToPath(new URL('../../docs/plugin-tokens.md', import.meta.url)),
      label: 'packages/ui-kit-system/docs/plugin-tokens.md',
      content: renderPluginContractDoc(),
    },
  ]
}
