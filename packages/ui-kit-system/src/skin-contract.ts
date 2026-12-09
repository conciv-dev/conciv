export type SchemePair = {light: string; dark: string}

export const SKIN_SCHEME_ANCHORS = [
  'chat-canvas',
  'chat-surface',
  'chat-raised',
  'chat-sunken',
  'chat-backdrop',
  'chat-text',
  'chat-text-secondary',
  'chat-text-muted',
  'chat-accent',
  'chat-danger',
  'chat-success',
  'chat-warn',
  'chat-on-color',
  'chat-shadow-sm',
  'chat-shadow-lg',
  'chat-syntax-function',
  'chat-syntax-constant',
] as const

export const SKIN_SCALAR_ANCHORS = [
  'chat-font',
  'chat-font-display',
  'chat-mono',
  'chat-radius-sm',
  'chat-radius-md',
  'chat-radius-lg',
  'chat-radius-chip',
  'chat-radius-pill',
  'chat-radius-surface-sm',
  'chat-radius-surface-md',
  'chat-radius-surface-lg',
  'chat-ease',
  'chat-ease-expo',
  'chat-ease-in-out',
  'chat-duration-normal',
  'chat-duration-slow',
  'chat-space',
] as const

type SkinSchemeAnchorName = (typeof SKIN_SCHEME_ANCHORS)[number]
export type SkinScalarAnchorName = (typeof SKIN_SCALAR_ANCHORS)[number]
export type SkinAnchorName = SkinSchemeAnchorName | SkinScalarAnchorName

export type SkinColorPairs = Record<SkinSchemeAnchorName, SchemePair>
export type SkinScalars = Record<SkinScalarAnchorName, string>

export type Skin = {
  name: string
  label: string
  description: string
  pairs: SkinColorPairs
  scalars: SkinScalars
}

export const SKIN_ANCHOR_GROUPS = [
  'backgrounds',
  'text',
  'status',
  'shadows',
  'syntax',
  'type',
  'radii',
  'motion',
  'density',
] as const

export type SkinAnchorGroup = (typeof SKIN_ANCHOR_GROUPS)[number]

export type AnchorDoc = {group: SkinAnchorGroup; description: string}

export type TokenDefinition = {value: string; description: string}

export const SKIN_ANCHOR_DOCS: Record<SkinAnchorName, AnchorDoc> = {
  'chat-canvas': {group: 'backgrounds', description: 'What the thread and its content sit on.'},
  'chat-surface': {group: 'backgrounds', description: 'Panel chrome: header, rail, status bar, settings.'},
  'chat-raised': {
    group: 'backgrounds',
    description: 'Floating layers: menus, popovers, dialogs, tooltips. Translucent.',
  },
  'chat-sunken': {group: 'backgrounds', description: 'Inset areas: code, tables, read-only fields, the queue.'},
  'chat-backdrop': {group: 'backgrounds', description: 'Modal scrim.'},
  'chat-text': {group: 'text', description: 'Body text.'},
  'chat-text-secondary': {group: 'text', description: 'Labels, secondary prose, verbs, frame text.'},
  'chat-text-muted': {group: 'text', description: 'Metadata, timestamps, microlabels, hints.'},
  'chat-accent': {
    group: 'status',
    description: 'Brand accent: text, icons, solid fills, links, the focus ring and a selected edge.',
  },
  'chat-danger': {group: 'status', description: 'Error: text, icons, solid fills, and the border of a field in error.'},
  'chat-success': {group: 'status', description: 'Success: text, icons and solid fills.'},
  'chat-warn': {group: 'status', description: 'Warning: text, icons and solid fills.'},
  'chat-on-color': {group: 'status', description: 'Text and icons on any solid status fill.'},
  'chat-shadow-sm': {group: 'shadows', description: 'Tight elevation for small controls.'},
  'chat-shadow-lg': {group: 'shadows', description: 'Wide elevation for floating surfaces.'},
  'chat-syntax-function': {group: 'syntax', description: 'Function names in code.'},
  'chat-syntax-constant': {group: 'syntax', description: 'Constants, links, and ANSI blue and cyan in code.'},
  'chat-font': {group: 'type', description: 'Body font stack.'},
  'chat-font-display': {group: 'type', description: 'Display font stack for titles and rails.'},
  'chat-mono': {group: 'type', description: 'Monospace font stack for code, paths and terminals.'},
  'chat-radius-sm': {group: 'radii', description: 'Inline control radius, smallest step.'},
  'chat-radius-md': {group: 'radii', description: 'Inline control radius, default step.'},
  'chat-radius-lg': {group: 'radii', description: 'Inline control radius, largest step.'},
  'chat-radius-chip': {group: 'radii', description: 'Chip and tag radius.'},
  'chat-radius-pill': {group: 'radii', description: 'Fully rounded radius for pills and avatars.'},
  'chat-radius-surface-sm': {group: 'radii', description: 'Floating surface radius, smallest step.'},
  'chat-radius-surface-md': {group: 'radii', description: 'Floating surface radius, default step.'},
  'chat-radius-surface-lg': {group: 'radii', description: 'Floating surface radius, largest step.'},
  'chat-ease': {group: 'motion', description: 'Default easing curve for state changes.'},
  'chat-ease-expo': {group: 'motion', description: 'Decisive easing curve for entrances and exits.'},
  'chat-ease-in-out': {group: 'motion', description: 'Symmetric easing curve for a motion that goes and comes back.'},
  'chat-duration-normal': {group: 'motion', description: 'Default duration for a state change.'},
  'chat-duration-slow': {
    group: 'motion',
    description: 'Longer duration for a feedback effect that should stay readable.',
  },
  'chat-space': {
    group: 'density',
    description:
      'Spacing base unit of the conversation surfaces (thread and composer). Stay within roughly 8% of 0.25rem; text sizes ride the font scale and do not shrink with it.',
  },
}

export const SKIN_CLASS_PREFIX = 'chat-skin-'

export function skinClassName(name: string): string {
  return `${SKIN_CLASS_PREFIX}${name}`
}

export function schemePairValue(pair: SchemePair): string {
  return `light-dark(${pair.light}, ${pair.dark})`
}

const SHADOW_LENGTH = /^-?(\d+\.?\d*|\.\d+)([a-z]+)?$/

function splitTopLevel(value: string, separator: RegExp): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of value) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (depth === 0 && separator.test(char)) {
      parts.push(current)
      current = ''
    } else {
      current += char
    }
  }
  return [...parts, current].map((part) => part.trim()).filter((part) => part !== '')
}

function isShadowColor(part: string): boolean {
  return part !== 'inset' && !SHADOW_LENGTH.test(part)
}

function shadowMismatch(name: SkinSchemeAnchorName, pair: SchemePair): Error {
  return new Error(
    `Shadow anchor --${name}: the light and dark halves may differ only in color, layer by layer. Light: "${pair.light}". Dark: "${pair.dark}".`,
  )
}

function shadowLayerValue(name: SkinSchemeAnchorName, layer: SchemePair): string {
  const light = splitTopLevel(layer.light, /\s/)
  const dark = splitTopLevel(layer.dark, /\s/)
  const sameGeometry =
    light.length === dark.length &&
    light.every((part, index) => {
      const darkPart = dark[index] ?? ''
      return isShadowColor(part) ? isShadowColor(darkPart) : part === darkPart
    })
  if (!sameGeometry) throw shadowMismatch(name, layer)
  return light.map((part, index) => (isShadowColor(part) ? `light-dark(${part}, ${dark[index]})` : part)).join(' ')
}

function shadowPairValue(name: SkinSchemeAnchorName, pair: SchemePair): string {
  const light = splitTopLevel(pair.light, /,/)
  const dark = splitTopLevel(pair.dark, /,/)
  if (light.length !== dark.length) throw shadowMismatch(name, pair)
  return light.map((layer, index) => shadowLayerValue(name, {light: layer, dark: dark[index] ?? ''})).join(', ')
}

function anchorPairValue(name: SkinSchemeAnchorName, pair: SchemePair): string {
  return SKIN_ANCHOR_DOCS[name].group === 'shadows' ? shadowPairValue(name, pair) : schemePairValue(pair)
}

export function anchorEntries(skin: Skin): [SkinAnchorName, string][] {
  const pairs = SKIN_SCHEME_ANCHORS.map((name): [SkinAnchorName, string] => [
    name,
    anchorPairValue(name, skin.pairs[name]),
  ])
  const scalars = SKIN_SCALAR_ANCHORS.map((name): [SkinAnchorName, string] => [name, skin.scalars[name]])
  return [...pairs, ...scalars]
}

export function anchorTokenDefinitions(skin: Skin): Record<string, TokenDefinition> {
  const entries = anchorEntries(skin).map(([name, value]): [string, TokenDefinition] => [
    name,
    {value, description: SKIN_ANCHOR_DOCS[name].description},
  ])
  return Object.fromEntries(entries)
}

function declarationBlock(entries: [string, string][]): string {
  return entries.map(([name, value]) => `  --${name}: ${value};`).join('\n')
}

export function skinSelectors(skin: Skin): string[] {
  const selector = skinClassName(skin.name)
  return [`:host(.${selector})`, `.${selector}`]
}

export function renderRule(selectors: string[], entries: [string, string][]): string {
  return `${selectors.join(',\n')} {\n${declarationBlock(entries)}\n}\n`
}
