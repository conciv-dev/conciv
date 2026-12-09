import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import type {Component, JSX} from 'solid-js'
import {For} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {expect, within} from 'storybook/test'
import manifest from './token-manifest.json' with {type: 'json'}
import {DERIVED_TOKENS} from './derived-tokens.js'
import {
  SKIN_ANCHOR_DOCS,
  TEXT_STEP_ANCHORS,
  TEXT_STEP_DOCS,
  TEXT_STEP_MAX_LIGHTNESS,
  isTextStepName,
  skinClassName,
  textStepName,
  type SkinAnchorGroup,
  type SkinAnchorName,
} from './skin-contract.js'

const meta: Meta = {title: 'Foundations/Tokens'}
export default meta
type Story = StoryObj

const SECTIONS = ['Backgrounds', 'Text', 'Borders', 'Status', 'Syntax', 'Elevation'] as const
type Section = (typeof SECTIONS)[number]

const GROUP_SECTIONS: Partial<Record<SkinAnchorGroup, Section>> = {
  backgrounds: 'Backgrounds',
  text: 'Text',
  status: 'Status',
  syntax: 'Syntax',
  shadows: 'Elevation',
}

const SOFT_SUFFIX = '-soft'
const HOVER_SUFFIX = '-hover'

type Theme = {skin: 'conciv' | 'terminal'; scheme: 'light' | 'dark'}

const THEMES: Theme[] = [
  {skin: 'conciv', scheme: 'light'},
  {skin: 'conciv', scheme: 'dark'},
  {skin: 'terminal', scheme: 'light'},
  {skin: 'terminal', scheme: 'dark'},
]

type Tone = {lightness: number; chroma: number}
type LabAnchor = {light: Tone; dark: Tone; alpha?: number}
type Paint = {hue: number; tint: number}
type Lab = {accentHue: number; tint: number; errorHue: number}

const PANEL: LabAnchor = {light: {lightness: 0.978, chroma: 0.006}, dark: {lightness: 0.205, chroma: 0.012}}

const NEUTRAL_ANCHORS: [string, LabAnchor][] = [
  ['chat-surface', PANEL],
  ['chat-raised', {...PANEL, alpha: 0.97}],
  ['chat-text', {light: {lightness: 0.25, chroma: 0.03}, dark: {lightness: 0.91, chroma: 0.012}}],
  ['chat-text-secondary', {light: {lightness: 0.43, chroma: 0.035}, dark: {lightness: 0.76, chroma: 0.02}}],
  ['chat-text-muted', {light: {lightness: 0.5, chroma: 0.03}, dark: {lightness: 0.66, chroma: 0.02}}],
]

const ACCENT: LabAnchor = {light: {lightness: 0.571, chroma: 0.209}, dark: {lightness: 0.7, chroma: 0.17}}
const DANGER: LabAnchor = {light: {lightness: 0.54, chroma: 0.19}, dark: {lightness: 0.72, chroma: 0.16}}

function isAnchorName(token: string): token is SkinAnchorName {
  return Object.hasOwn(SKIN_ANCHOR_DOCS, token)
}

function readSection(token: string): Section | undefined {
  if (isAnchorName(token)) return GROUP_SECTIONS[SKIN_ANCHOR_DOCS[token].group]
  if (isTextStepName(token)) return 'Status'
  if (token.startsWith('chat-border')) return 'Borders'
  if (token.endsWith(SOFT_SUFFIX) || token.endsWith(HOVER_SUFFIX)) return 'Status'
  return 'Backgrounds'
}

function readDescription(token: string): string {
  if (isAnchorName(token)) return SKIN_ANCHOR_DOCS[token].description
  if (isTextStepName(token)) return TEXT_STEP_DOCS[token].description
  return DERIVED_TOKENS[token]?.description ?? ''
}

function oklch(tone: Tone, paint: Paint & {alpha?: number}): string {
  const alpha = paint.alpha === undefined ? '' : ` / ${paint.alpha}`
  return `oklch(${tone.lightness} ${(tone.chroma * paint.tint).toFixed(4)} ${paint.hue}${alpha})`
}

function labPair(anchor: LabAnchor, paint: Paint): string {
  const light = oklch(anchor.light, {...paint, alpha: anchor.alpha})
  const dark = oklch(anchor.dark, {...paint, alpha: anchor.alpha})
  return `light-dark(${light}, ${dark})`
}

function labTextStep(anchor: LabAnchor): LabAnchor {
  return {...anchor, light: {...anchor.light, lightness: Math.min(anchor.light.lightness, TEXT_STEP_MAX_LIGHTNESS)}}
}

function labOverrides(lab: Lab): [string, string][] {
  const neutrals = NEUTRAL_ANCHORS.map(([token, anchor]): [string, string] => [
    token,
    labPair(anchor, {hue: lab.accentHue, tint: lab.tint}),
  ])
  return [
    ...neutrals,
    ['chat-accent', labPair(ACCENT, {hue: lab.accentHue, tint: 1})],
    ['chat-danger', labPair(DANGER, {hue: lab.errorHue, tint: 1})],
    [textStepName('chat-accent'), labPair(labTextStep(ACCENT), {hue: lab.accentHue, tint: 1})],
    [textStepName('chat-danger'), labPair(labTextStep(DANGER), {hue: lab.errorHue, tint: 1})],
  ]
}

function readLab(form: HTMLFormElement): Lab {
  const data = new FormData(form)
  return {
    accentHue: Number(data.get('accent-hue')),
    tint: Number(data.get('tint-strength')),
    errorHue: Number(data.get('error-hue')),
  }
}

type SwatchProperty = 'background-color' | 'color' | 'border-color' | 'box-shadow'

function Swatch(props: {
  token: string
  theme: Theme
  property: SwatchProperty
  class?: string
  children?: JSX.Element
}) {
  return (
    <div
      role="img"
      aria-label={`${props.token} ${props.theme.scheme} ${props.theme.skin}`}
      class={props.class}
      style={{[props.property]: `var(--${props.token})`}}
      onPointerEnter={(event) => {
        event.currentTarget.title = getComputedStyle(event.currentTarget).getPropertyValue(props.property)
      }}
    >
      {props.children}
    </div>
  )
}

function SampleRow(props: {class: string; label: string}) {
  return <div class={`${props.class} px-1.5 py-0.5`}>Aa {props.label}</div>
}

function BorderBox(props: {token: string; class: string}) {
  return (
    <div class={`${props.class} p-1.5`}>
      <div class="border border-solid h-4" style={{'border-color': `var(--${props.token})`}} />
    </div>
  )
}

type SampleProps = {token: string; theme: Theme}

type Drawing = 'background' | 'text' | 'border' | 'status' | 'text-step' | 'soft' | 'on-color' | 'syntax' | 'elevation'

function readDrawing(token: string, section: Section | undefined): Drawing {
  if (section === 'Text') return 'text'
  if (section === 'Borders') return 'border'
  if (section === 'Syntax') return 'syntax'
  if (section === 'Elevation') return 'elevation'
  if (section !== 'Status') return 'background'
  if (token === 'chat-on-color') return 'on-color'
  if (isTextStepName(token)) return 'text-step'
  return token.endsWith(SOFT_SUFFIX) ? 'soft' : 'status'
}

function TextSample(props: SampleProps) {
  return (
    <Swatch token={props.token} theme={props.theme} property="color" class="text-chat-xs flex flex-col">
      <SampleRow class="bg-chat-canvas" label="canvas" />
      <SampleRow class="bg-chat-surface" label="surface" />
      <SampleRow class="bg-chat-sunken" label="sunken" />
    </Swatch>
  )
}

function BorderSample(props: SampleProps) {
  return (
    <Swatch token={props.token} theme={props.theme} property="border-color" class="flex flex-col">
      <BorderBox token={props.token} class="bg-chat-surface" />
      <BorderBox token={props.token} class="bg-chat-sunken" />
    </Swatch>
  )
}

function OnColorSample(props: SampleProps) {
  return (
    <Swatch token={props.token} theme={props.theme} property="color" class="text-chat-xs gap-1 grid grid-cols-2">
      <span class="px-1.5 py-0.5 rounded-chat-sm bg-chat-accent">Aa</span>
      <span class="px-1.5 py-0.5 rounded-chat-sm bg-chat-danger">Aa</span>
      <span class="px-1.5 py-0.5 rounded-chat-sm bg-chat-success">Aa</span>
      <span class="px-1.5 py-0.5 rounded-chat-sm bg-chat-warn">Aa</span>
    </Swatch>
  )
}

function readSoftTextStep(token: string): string {
  const anchor = TEXT_STEP_ANCHORS.find((name) => `${name}${SOFT_SUFFIX}` === token)
  return anchor ? textStepName(anchor) : 'chat-text'
}

function readTextStepAnchor(token: string): string {
  return TEXT_STEP_ANCHORS.find((anchor) => textStepName(anchor) === token) ?? token
}

function SoftSample(props: SampleProps) {
  return (
    <Swatch
      token={props.token}
      theme={props.theme}
      property="background-color"
      class="text-chat-xs px-1.5 py-0.5 border border-chat-border rounded-chat-chip border-solid"
    >
      <span style={{color: `var(--${readSoftTextStep(props.token)})`}}>Badge</span>
    </Swatch>
  )
}

function TextStepSample(props: SampleProps) {
  const anchor = () => readTextStepAnchor(props.token)
  return (
    <Swatch token={props.token} theme={props.theme} property="color" class="text-chat-xs flex flex-col">
      <SampleRow class="bg-chat-canvas" label="canvas" />
      <SampleRow class="bg-chat-surface" label="surface" />
      <SampleRow class="bg-chat-sunken" label="sunken" />
      <div class="px-1.5 py-0.5" style={{'background-color': `var(--${anchor()}${SOFT_SUFFIX})`}}>
        Aa soft
      </div>
    </Swatch>
  )
}

function StatusSample(props: SampleProps) {
  return (
    <Swatch
      token={props.token}
      theme={props.theme}
      property="border-color"
      class="text-chat-xs p-1 border rounded-chat-sm border-solid flex flex-col gap-1 items-start"
    >
      <span
        class="text-chat-on-color px-2 py-0.5 rounded-chat-sm"
        style={{'background-color': `var(--${props.token})`}}
      >
        Solid
      </span>
    </Swatch>
  )
}

function SyntaxSample(props: SampleProps) {
  return (
    <Swatch
      token={props.token}
      theme={props.theme}
      property="color"
      class="text-chat-xs font-chat-mono px-1.5 py-1 rounded-chat-sm bg-chat-sunken"
    >
      <span class="text-chat-accent-text">const</span> {props.token.replace('chat-syntax-', '')}{' '}
      <span class="text-chat-text-muted">=</span> <span class="text-chat-success-text">'ok'</span>
    </Swatch>
  )
}

function ElevationSample(props: SampleProps) {
  return (
    <Swatch
      token={props.token}
      theme={props.theme}
      property="box-shadow"
      class="m-2 rounded-chat-surface-md bg-chat-raised h-8"
    />
  )
}

function BackgroundSample(props: SampleProps) {
  return (
    <Swatch
      token={props.token}
      theme={props.theme}
      property="background-color"
      class="border border-chat-border rounded-chat-sm border-solid h-8"
    />
  )
}

const DRAWINGS: Record<Drawing, Component<SampleProps>> = {
  background: BackgroundSample,
  text: TextSample,
  border: BorderSample,
  status: StatusSample,
  'text-step': TextStepSample,
  soft: SoftSample,
  'on-color': OnColorSample,
  syntax: SyntaxSample,
  elevation: ElevationSample,
}

function TokenCard(props: {token: string; section: Section}) {
  return (
    <article class="p-3 border border-chat-border rounded-chat-surface-md border-solid flex flex-col gap-2">
      <h3 class="text-chat-sm font-chat-mono">{props.token}</h3>
      <p class="text-chat-xs text-chat-text-secondary">{readDescription(props.token)}</p>
      <div class="gap-2 grid grid-cols-4">
        <For each={THEMES}>
          {(theme) => (
            <div
              class={`${theme.scheme}  ${skinClassName(theme.skin)} text-chat-text p-1.5 rounded-chat-sm bg-chat-canvas flex flex-col gap-1`}
            >
              <span class="text-chat-micro text-chat-text-secondary">
                {theme.skin} {theme.scheme}
              </span>
              <Dynamic
                component={DRAWINGS[readDrawing(props.token, props.section)]}
                token={props.token}
                theme={theme}
              />
            </div>
          )}
        </For>
      </div>
    </article>
  )
}

function LabSlider(props: {name: string; label: string; min: number; max: number; step: number; value: number}) {
  return (
    <label class="text-chat-xs text-chat-text-secondary flex flex-col gap-1">
      {props.label}
      <input type="range" name={props.name} min={props.min} max={props.max} step={props.step} value={props.value} />
    </label>
  )
}

function TokenPalette() {
  function applyLab(form: HTMLFormElement) {
    const overrides = labOverrides(readLab(form))
    const concivWrappers = form.parentElement?.querySelectorAll<HTMLElement>(`.${skinClassName('conciv')}`) ?? []
    for (const wrapper of concivWrappers)
      for (const [token, value] of overrides) wrapper.style.setProperty(`--${token}`, value)
  }
  return (
    <div class="flex flex-col gap-6">
      <form class="gap-3 grid grid-cols-3" onInput={(event) => applyLab(event.currentTarget)}>
        <LabSlider name="accent-hue" label="Accent hue" min={0} max={360} step={0.1} value={21.1} />
        <LabSlider name="tint-strength" label="Tint strength" min={0} max={3} step={0.05} value={1} />
        <LabSlider name="error-hue" label="Error hue" min={0} max={360} step={0.1} value={47} />
      </form>
      <For each={SECTIONS}>
        {(section) => (
          <section class="flex flex-col gap-3">
            <h2 class="text-chat-lg font-chat-display">{section}</h2>
            <For each={manifest.color.filter((token) => readSection(token) === section)}>
              {(token) => <TokenCard token={token} section={section} />}
            </For>
          </section>
        )}
      </For>
    </div>
  )
}

export const Palette: Story = {
  render: () => <TokenPalette />,
  play: async ({canvasElement}) => {
    await expect(
      within(canvasElement)
        .getAllByRole('heading', {level: 2})
        .map((h) => h.textContent),
    ).toEqual(['Backgrounds', 'Text', 'Borders', 'Status', 'Syntax', 'Elevation'])
  },
}
