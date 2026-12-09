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
  'chat-syntax-function',
  'chat-syntax-constant',
] as const

export const SKIN_SHADOW_ANCHORS = ['chat-shadow-sm', 'chat-shadow-lg'] as const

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
type SkinShadowAnchorName = (typeof SKIN_SHADOW_ANCHORS)[number]
export type SkinScalarAnchorName = (typeof SKIN_SCALAR_ANCHORS)[number]
export type SkinAnchorName = SkinSchemeAnchorName | SkinShadowAnchorName | SkinScalarAnchorName

export type SkinColorPairs = Record<SkinSchemeAnchorName, SchemePair>
export type SkinShadow = SchemePair & {geometry: string}
export type SkinShadows = Record<SkinShadowAnchorName, SkinShadow>
export type SkinScalars = Record<SkinScalarAnchorName, string>

export type Skin = {
  name: string
  label: string
  description: string
  pairs: SkinColorPairs
  shadows: SkinShadows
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
    description: 'Brand accent: icons, solid fills, the focus ring and a selected edge. Never text.',
  },
  'chat-danger': {
    group: 'status',
    description: 'Error: icons, solid fills and the border of a field in error. Never text.',
  },
  'chat-success': {group: 'status', description: 'Success: icons and solid fills. Never text.'},
  'chat-warn': {group: 'status', description: 'Warning: icons and solid fills. Never text.'},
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

export const TEXT_STEP_ANCHORS = ['chat-accent', 'chat-danger', 'chat-success', 'chat-warn'] as const

type TextStepAnchorName = (typeof TEXT_STEP_ANCHORS)[number]

type TextStepName = `${TextStepAnchorName}-text`

export const TEXT_STEP_MAX_LIGHTNESS = 0.48

export function textStepName(anchor: TextStepAnchorName): TextStepName {
  return `${anchor}-text`
}

const TEXT_STEP_NAMES: readonly TextStepName[] = TEXT_STEP_ANCHORS.map(textStepName)

export function isTextStepName(name: string): name is TextStepName {
  return TEXT_STEP_NAMES.some((step) => step === name)
}

const TEXT_STEP_USES: Record<TextStepAnchorName, string> = {
  'chat-accent': 'links, code keywords, accent labels and badge text on `chat-accent-soft`',
  'chat-danger': 'error messages, deleted lines and badge text on `chat-danger-soft`',
  'chat-success': 'code strings, inserted lines, success labels and badge text on `chat-success-soft`',
  'chat-warn': 'warnings, permission labels and badge text on `chat-warn-soft`',
}

function textStepDoc(anchor: TextStepAnchorName): {description: string} {
  return {
    description: `Text in the ${anchor.slice('chat-'.length)} color: ${TEXT_STEP_USES[anchor]}. Generated from the anchor; a skin never sets it.`,
  }
}

export const TEXT_STEP_DOCS: Record<TextStepName, {description: string}> = {
  'chat-accent-text': textStepDoc('chat-accent'),
  'chat-danger-text': textStepDoc('chat-danger'),
  'chat-success-text': textStepDoc('chat-success'),
  'chat-warn-text': textStepDoc('chat-warn'),
}

export const SKIN_CLASS_PREFIX = 'chat-skin-'

export function skinClassName(name: string): string {
  return `${SKIN_CLASS_PREFIX}${name}`
}

export function schemePairValue(pair: SchemePair): string {
  return `light-dark(${pair.light}, ${pair.dark})`
}

function shadowValue(shadow: SkinShadow): string {
  return `${shadow.geometry} ${schemePairValue(shadow)}`
}

export function anchorEntries(skin: Skin): [SkinAnchorName, string][] {
  const pairs = SKIN_SCHEME_ANCHORS.map((name): [SkinAnchorName, string] => [name, schemePairValue(skin.pairs[name])])
  const shadows = SKIN_SHADOW_ANCHORS.map((name): [SkinAnchorName, string] => [name, shadowValue(skin.shadows[name])])
  const scalars = SKIN_SCALAR_ANCHORS.map((name): [SkinAnchorName, string] => [name, skin.scalars[name]])
  return [...pairs, ...shadows, ...scalars]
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
