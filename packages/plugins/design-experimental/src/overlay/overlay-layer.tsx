import {For, Show, createMemo, type JSX} from 'solid-js'
import type {FindingFacts} from '../model/row.js'
import type {PaintedBy} from './live-page.js'
import type {Drawn, DrawOutput} from './overlay-draw-machine.js'
import {cardAt} from './overlay-draw-machine.js'
import type {Box} from './overlay-rpc.js'
import type {OverlayHeld} from './overlay-state.js'
import {GHOST_DASH, LAYER_LABEL, LAYER_TONES, NO_FILL, REFUSED_DASH, REFUSED_EDGE} from './overlay-tones.js'

export type DrawTone = 'live' | 'stale' | 'unchecked'

export type LayerDeps = {
  readonly held: OverlayHeld
  readonly drawn: () => DrawOutput
  readonly tone: () => DrawTone
  readonly banner: () => string | null
  readonly painted: () => ReadonlyMap<string, PaintedBy> | null
  readonly findingsAt: (drawn: Drawn) => readonly FindingFacts[]
  readonly components: () => ReadonlyMap<string, number>
  readonly collapsedOver: (drawn: Drawn) => readonly Drawn[]
  readonly viewport: () => {readonly w: number; readonly h: number}
}

const CARD_WIDTH = 320

const CARD_HEIGHT = 384

const LABEL_WIDTH = 44

const LABEL_HEIGHT = 18

const CARD_STYLE =
  'pointer-events-none absolute w-80 rounded-lg border border-base bg-raised shadow-lg p-2 flex flex-col gap-1.5'

const BANNER_STYLE =
  'pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 max-w-md rounded-pill border border-base bg-raised shadow-sm px-3 py-1 text-xs color-muted text-center'

const ROW = 'flex items-baseline gap-1.5 text-xs'

const KEY_STYLE = 'font-mono text-xs color-faint truncate'

const DIM: Readonly<Record<DrawTone, string>> = {live: '', stale: '', unchecked: 'opacity-70'}

const px = (value: number): string => `${String(Math.round(value))}px`

const boxStyle = (box: Box) => ({left: px(box.x), top: px(box.y), width: px(box.w), height: px(box.h)})

const readEdge = (input: {readonly drawn: Drawn; readonly tone: DrawTone; readonly lit: boolean}): string => {
  const tones = LAYER_TONES[input.drawn.layer]
  if (input.tone === 'stale') return `${REFUSED_EDGE} ${REFUSED_DASH}`
  const dash = input.drawn.ghost ? GHOST_DASH : tones.dash
  return `${input.lit || input.drawn.departure === 'departs' ? tones.line : tones.edge} ${dash}`
}

const readFill = (input: {readonly drawn: Drawn; readonly tone: DrawTone; readonly lit: boolean}): string => {
  if (input.tone === 'stale') return NO_FILL
  if (input.lit) return LAYER_TONES[input.drawn.layer].fill
  return NO_FILL
}

const labelled = (input: {readonly drawn: Drawn; readonly lit: boolean}): boolean =>
  (input.lit || input.drawn.ghost) && input.drawn.box.w >= LABEL_WIDTH && input.drawn.box.h >= LABEL_HEIGHT

const shortened = (text: string | null, at: number): string | null =>
  text === null || text.length <= at ? text : `${text.slice(0, at)}…`

function Fact(props: {readonly name: string; readonly children: JSX.Element}): JSX.Element {
  return (
    <div class={ROW}>
      <span class="color-faint shrink-0">{props.name}</span>
      <span class="color-base min-w-0 break-words">{props.children}</span>
    </div>
  )
}

function PairFacts(props: {readonly drawn: Drawn}): JSX.Element {
  return (
    <>
      <Show when={props.drawn.node.state !== null}>
        <Fact name="pair">
          {props.drawn.node.state}
          <Show when={props.drawn.node.confidence !== null}>
            {` · confidence ${(props.drawn.node.confidence ?? 0).toFixed(2)} · margin ${(props.drawn.node.margin ?? 0).toFixed(2)}`}
          </Show>
        </Fact>
      </Show>
      <Show when={props.drawn.node.pairedTo !== null}>
        <Fact name="page">{props.drawn.node.pairedTo}</Fact>
      </Show>
      <Show when={props.drawn.node.reason !== null}>
        <Fact name="by">{props.drawn.node.reason}</Fact>
      </Show>
      <Show when={props.drawn.node.sourceKey !== null}>
        <Fact name="source">{props.drawn.node.sourceKey}</Fact>
      </Show>
      <Show when={props.drawn.node.unitKey !== null}>
        <Fact name="unit">{props.drawn.node.unitKey}</Fact>
      </Show>
    </>
  )
}

const PLACED_BY: Readonly<Record<'partner' | 'projected', string>> = {
  partner:
    'drawn on the page element this node is paired with, at the size the design states for it, so the two strokes read as one claim about one thing',
  projected:
    'the page built nothing this node is paired with, so this box is projected from the design canvas by the registration vote and names a place on the page rather than an element of it',
}

const DEPARTED =
  'the design states another size here than the page element it is paired with builds, and the band between the two strokes is the departure'

const AGREED = 'the page element this node is paired with is built at the size the design states, within a pixel'

const ORPHANED =
  'the pairing found no page element for this node, so this box is where the design states it goes and nothing on the page answers it'

const UNNAMED_BY_ANY_ROW =
  'no row of this revision names this design node at all, so this box is where the design states it goes and nothing says whether the page built it'

const ghostSaid = (drawn: Drawn): string => (drawn.node.state === 'orphan' ? ORPHANED : UNNAMED_BY_ANY_ROW)

function DesignFacts(props: {readonly deps: LayerDeps; readonly drawn: Drawn}): JSX.Element {
  return (
    <>
      <Show when={props.drawn.node.stated !== null}>
        <Fact name="states">
          {`${String(Math.round(props.drawn.node.stated?.w ?? 0))}×${String(Math.round(props.drawn.node.stated?.h ?? 0))} at ${String(Math.round(props.drawn.node.stated?.x ?? 0))},${String(Math.round(props.drawn.node.stated?.y ?? 0))}`}
        </Fact>
      </Show>
      <Show when={props.drawn.ghost}>
        <Fact name="built">{ghostSaid(props.drawn)}</Fact>
      </Show>
      <Show when={props.drawn.placedBy}>{(placed) => <Fact name="placed">{PLACED_BY[placed()]}</Fact>}</Show>
      <Show when={props.drawn.departure === 'departs'}>
        <Fact name="departs">{DEPARTED}</Fact>
      </Show>
      <Show when={props.drawn.departure === 'agrees'}>
        <Fact name="agrees">{AGREED}</Fact>
      </Show>
      <Show when={props.deps.collapsedOver(props.drawn).length > 0}>
        <Fact name="spacing">
          {`${props.deps
            .collapsedOver(props.drawn)
            .map((one) => one.name ?? one.key)
            .join(' › ')} · frames around this one that paint nothing and position nothing, so they are not drawn`}
        </Fact>
      </Show>
      <PairFacts drawn={props.drawn} />
      <Show when={props.drawn.node.text !== null}>
        <Fact name="text">{shortened(props.drawn.node.text, 80)}</Fact>
      </Show>
    </>
  )
}

function PageFacts(props: {readonly drawn: Drawn}): JSX.Element {
  return (
    <>
      <Fact name="box">
        {`${String(Math.round(props.drawn.box.w))}×${String(Math.round(props.drawn.box.h))} on the page now`}
      </Fact>
      <Show when={props.drawn.node.text !== null}>
        <Fact name="text">{shortened(props.drawn.node.text, 80)}</Fact>
      </Show>
      <Show when={props.drawn.node.unitKey !== null}>
        <Fact name="unit">{props.drawn.node.unitKey}</Fact>
      </Show>
    </>
  )
}

function PaintedFacts(props: {readonly painted: PaintedBy | undefined}): JSX.Element {
  return (
    <Show
      when={props.painted}
      fallback={<Fact name="read">the stylesheets of this page were not read, so no rule is named here</Fact>}
    >
      {(read) => (
        <>
          <Fact name="rules">
            {`${String(read().declarations)} declarations from ${String(read().sheets.length)} sheets, read from the page as it stands now`}
          </Fact>
          <Show when={read().container !== null}>
            <Fact name="container">{read().container}</Fact>
          </Show>
          <For each={read().won}>
            {(won) => (
              <div class="px-1.5 py-1 rounded-sm bg-sunken flex flex-col gap-0.5">
                <div class={ROW}>
                  <span class="color-warning font-mono">{won.property}</span>
                  <span class="color-base font-mono min-w-0 truncate">{shortened(won.value, 40)}</span>
                </div>
                <div
                  class={KEY_STYLE}
                >{`${won.selector ?? 'this element alone'} · ${shortened(won.sheet, 48) ?? 'an unnamed sheet'}`}</div>
              </div>
            )}
          </For>
        </>
      )}
    </Show>
  )
}

function ComponentFacts(props: {readonly drawn: Drawn; readonly instances: number}): JSX.Element {
  return (
    <>
      <Show when={props.drawn.name !== null}>
        <Fact name="renders">{`<${props.drawn.name ?? ''}>`}</Fact>
      </Show>
      <Show when={props.drawn.node.sourceKey !== null}>
        <Fact name="authored">
          {`${props.drawn.node.sourceKey ?? ''} · ${String(props.instances)} instances of that site are drawn here`}
        </Fact>
      </Show>
      <PairFacts drawn={props.drawn} />
    </>
  )
}

function Causes(props: {readonly findings: readonly FindingFacts[]}): JSX.Element {
  return (
    <Show when={props.findings.length > 0}>
      <div class="pt-1.5 border-t border-base flex flex-col gap-0.5">
        <For each={props.findings.slice(0, 4)}>
          {(finding) => (
            <div class={ROW}>
              <span
                class={`rounded-pill shrink-0 size-1.5 ${finding.verdict === 'violated' ? 'bg-error' : 'bg-success'}`}
              />
              <span class="color-base min-w-0 truncate">
                {`${finding.kind} · ${finding.verdict ?? finding.because ?? 'unscored'} · read at ${String(finding.widthFrom)}–${String(finding.widthTo)}px`}
              </span>
            </div>
          )}
        </For>
        <Show when={props.findings.length > 4}>
          <div class="text-xs color-faint">{`and ${String(props.findings.length - 4)} more at this node`}</div>
        </Show>
      </div>
    </Show>
  )
}

function HoverCard(props: {readonly deps: LayerDeps; readonly drawn: Drawn}): JSX.Element {
  const at = createMemo(() =>
    cardAt({box: props.drawn.box, card: {w: CARD_WIDTH, h: CARD_HEIGHT}, view: props.deps.viewport()}),
  )
  const tones = () => LAYER_TONES[props.drawn.layer]
  const findings = createMemo(() => props.deps.findingsAt(props.drawn))

  return (
    <div class={CARD_STYLE} style={{left: px(at().x), top: px(at().y)}}>
      <div class="flex gap-1.5 items-center">
        <span class={`rounded-pill shrink-0 size-2 ${tones().dot}`} />
        <span class={`text-xs tracking-chat-caps font-semibold uppercase ${tones().text}`}>
          {LAYER_LABEL[props.drawn.layer]}
        </span>
        <span class="text-sm color-base flex-1 min-w-0 truncate">{props.drawn.name ?? '(unnamed)'}</span>
      </div>
      <div class={KEY_STYLE}>{props.drawn.key}</div>
      <div class="flex flex-col gap-1">
        <Show when={props.drawn.layer === 'fom'}>
          <DesignFacts deps={props.deps} drawn={props.drawn} />
        </Show>
        <Show when={props.drawn.layer === 'dom'}>
          <PageFacts drawn={props.drawn} />
        </Show>
        <Show when={props.drawn.layer === 'cssom'}>
          <PairFacts drawn={props.drawn} />
          <PaintedFacts painted={props.deps.painted()?.get(props.drawn.key)} />
        </Show>
        <Show when={props.drawn.layer === 'com'}>
          <ComponentFacts
            drawn={props.drawn}
            instances={props.deps.components().get(props.drawn.node.sourceKey ?? props.drawn.name ?? '') ?? 0}
          />
        </Show>
      </div>
      <Causes findings={findings()} />
    </div>
  )
}

function Rectangle(props: {readonly deps: LayerDeps; readonly drawn: Drawn}): JSX.Element {
  const lit = () => props.deps.held.state.hovered === props.drawn.id || props.deps.held.state.pinned === props.drawn.id
  const tones = () => LAYER_TONES[props.drawn.layer]

  return (
    <div
      class={`border pointer-events-auto trans-color-bg absolute ${readEdge({drawn: props.drawn, tone: props.deps.tone(), lit: lit()})}  ${readFill({drawn: props.drawn, tone: props.deps.tone(), lit: lit()})}`}
      style={boxStyle(props.drawn.box)}
      onMouseEnter={() => props.deps.held.write({hovered: props.drawn.id})}
      onMouseLeave={() => props.deps.held.write({hovered: null})}
      onClick={(event) => {
        event.preventDefault()
        props.deps.held.write({pinned: props.deps.held.state.pinned === props.drawn.id ? null : props.drawn.id})
      }}
    >
      <Show when={labelled({drawn: props.drawn, lit: lit()})}>
        <span
          class={`text-xs leading-none px-1 rounded-ee-sm bg-raised flex gap-1 items-center left-0 top-0 absolute ${tones().text}`}
        >
          <span class="tracking-chat-caps font-semibold uppercase">{LAYER_LABEL[props.drawn.layer]}</span>
          <span class="color-base max-w-32 truncate">{props.drawn.name ?? props.drawn.key}</span>
        </span>
      </Show>
      <Show when={props.drawn.node.violated > 0}>
        <span class="rounded-pill bg-error size-1.5 right-0 top-0 absolute" />
      </Show>
    </div>
  )
}

export function DesignOverlayLayer(props: {readonly deps: LayerDeps}): JSX.Element {
  const shown = createMemo(() => props.deps.drawn().drawn)
  const focused = createMemo(() => {
    const id = props.deps.held.state.hovered ?? props.deps.held.state.pinned
    return id === null ? null : (shown().find((one) => one.id === id) ?? null)
  })

  return (
    <Show when={props.deps.held.state.on}>
      <div class={`inset-0 absolute ${DIM[props.deps.tone()]}`}>
        <For each={shown()}>{(drawn) => <Rectangle deps={props.deps} drawn={drawn} />}</For>
      </div>
      <Show when={focused()}>{(drawn) => <HoverCard deps={props.deps} drawn={drawn()} />}</Show>
      <Show when={props.deps.banner()}>{(text) => <div class={BANNER_STYLE}>{text()}</div>}</Show>
    </Show>
  )
}
