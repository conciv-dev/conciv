import {fileURLToPath} from 'node:url'
import {theme} from '@internal/uno-preset/theme'
import {DERIVED_TOKENS} from '../derived-tokens.ts'
import {anchorEntries, renderRule, skinSelectors, type Skin} from '../skin-contract.ts'
import {renderPluginContractDoc, renderSkinContractDoc} from './contract-docs.ts'
import {ALL_SKINS, BASE_SKIN, OVERLAY_SKINS} from './generated-skins.ts'
import {textStepEntries} from './text-step.ts'

const ROOT_SELECTORS = [':host', ':root']

const SCHEME_RULES = ['.light {\n  color-scheme: light;\n}', '.dark {\n  color-scheme: dark;\n}'].join('\n\n')

const SKINNED_SCALES = ['font', 'radius', 'ease', 'shadow'] as const

function themeEntries(skin: Skin): [string, string][] {
  const overrides: Partial<Record<string, string>> = skin.theme ?? {}
  return SKINNED_SCALES.flatMap((scale) =>
    Object.entries(theme[scale]).map(([key, value]): [string, string] => {
      const name = `${scale}-${key}`
      return [name, overrides[name] ?? value]
    }),
  )
}

function sharedEntries(): [string, string][] {
  return Object.entries(DERIVED_TOKENS).map(([name, def]): [string, string] => [name, def.value])
}

function skinEntries(skin: Skin): [string, string][] {
  return [...anchorEntries(skin), ...themeEntries(skin), ...textStepEntries(skin)]
}

function renderTokensCss(): string {
  const rules = [
    `${ROOT_SELECTORS.join(',\n')} {\n  color-scheme: light dark;\n}\n`,
    renderRule([...ROOT_SELECTORS, ...skinSelectors(BASE_SKIN)], skinEntries(BASE_SKIN)),
    ...OVERLAY_SKINS.map((skin) => renderRule(skinSelectors(skin), skinEntries(skin))),
    renderRule([...ROOT_SELECTORS, ...ALL_SKINS.flatMap(skinSelectors)], sharedEntries()),
  ]
  return `${rules.join('\n')}\n${SCHEME_RULES}\n`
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
