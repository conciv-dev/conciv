export type Skin = {label: string; description: string}

export const SKINS = {
  conciv: {
    label: 'Conciv',
    description: 'The default look: warm panels tinted toward the brand crimson, with a crimson accent.',
  },
  terminal: {
    label: 'Terminal',
    description:
      'A monospace-forward look: warm paper on light, near-black on dark, phosphor-green accent, squared corners and flat elevation.',
  },
} satisfies Record<string, Skin>

export type SkinName = keyof typeof SKINS

export const DEFAULT_SKIN_NAME: SkinName = 'conciv'

export const SKIN_NAMES: SkinName[] = Object.keys(SKINS).filter((name): name is SkinName => name in SKINS)

export function isSkinName(value: string): value is SkinName {
  return Object.hasOwn(SKINS, value)
}

export function skinDefinition(name: SkinName): Skin {
  return SKINS[name]
}
