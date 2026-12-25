import {createContext, createMemo, For, Match, Show, Switch, useContext, type JSX} from 'solid-js'
import type {FindingFacts} from '../model/row.js'
import {readSitePosition} from '../page/stamps.js'
import type {PaintedBy} from './live-page.js'
import {cardAt, type Drawn, type DrawOutput} from './overlay-draw-machine.js'
import {
  readDesignNode,
  readInstanceNode,
  readPageNode,
  readPaintedNode,
  readSourceNode,
  type Box,
  type ComNodeView,
  type CssomNodeView,
  type DomNodeView,
  type FomNodeView,
  type PairedNodeView,
  type SrcNodeView,
} from './overlay-rpc.js'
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

const NO_INSTANCES = 0

const ONE_ELEMENT = 1

const CAUSES_SHOWN = 4

const TEXT_SHOWN = 80

const SELECTOR_SHOWN = 48

const VALUE_SHOWN = 40

const NOTHING_VIOLATED = 0

const CARD_STYLE =
  'pointer-events-none absolute w-xs rounded-lg border border-base bg-raised shadow-lg p-2 flex flex-col gap-1.5'

const DETAIL_STYLE = 'flex flex-col gap-1'

const ROW = 'flex items-baseline gap-1.5 text-xs'

const KEY_STYLE = 'font-mono text-xs color-faint truncate'

const OUTSIDE_A_ROOT = 'a DesignLayer part was rendered outside DesignLayer.Root, so it reads no node of its own'

type DesignLayerHeld = {
  readonly deps: LayerDeps
  readonly drawn: () => Drawn
  readonly lit: () => boolean
}

const DesignLayerContext = createContext<DesignLayerHeld>()

const useDesignLayer = (): DesignLayerHeld => {
  const held = useContext(DesignLayerContext)
  if (held === undefined) throw new Error(OUTSIDE_A_ROOT)
  return held
}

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

function Root(props: {readonly deps: LayerDeps; readonly drawn: Drawn; readonly children: JSX.Element}): JSX.Element {
  const held: DesignLayerHeld = {
    get deps() {
      return props.deps
    },
    drawn: () => props.drawn,
    lit: () => props.deps.held.state.hovered === props.drawn.id || props.deps.held.state.pinned === props.drawn.id,
  }

  return <DesignLayerContext.Provider value={held}>{props.children}</DesignLayerContext.Provider>
}

function LayerBox(props: {readonly children: JSX.Element}): JSX.Element {
  const {deps, drawn, lit} = useDesignLayer()

  return (
    <div
      class={`border pointer-events-auto trans-color-bg absolute ${readEdge({drawn: drawn(), tone: deps.tone(), lit: lit()})}  ${readFill({drawn: drawn(), tone: deps.tone(), lit: lit()})}`}
      style={boxStyle(drawn().box)}
      onMouseEnter={() => deps.held.write({hovered: drawn().id})}
      onMouseLeave={() => deps.held.write({hovered: null})}
      onClick={(event) => {
        event.preventDefault()
        deps.held.write({pinned: deps.held.state.pinned === drawn().id ? null : drawn().id})
      }}
    >
      {props.children}
      <Show when={drawn().node.violated > NOTHING_VIOLATED}>
        <span class="rounded-pill bg-error size-1.5 right-0 top-0 absolute" />
      </Show>
    </div>
  )
}

function Label(): JSX.Element {
  const {drawn, lit} = useDesignLayer()
  const tones = () => LAYER_TONES[drawn().layer]

  return (
    <Show when={labelled({drawn: drawn(), lit: lit()})}>
      <span
        class={`text-xs leading-none px-1 rounded-ee-sm bg-raised flex gap-1 items-center left-0 top-0 absolute ${tones().text}`}
      >
        <span class="tracking-chat-caps font-semibold uppercase">{LAYER_LABEL[drawn().layer]}</span>
        <span class="color-base max-w-32 truncate">{drawn().name ?? drawn().key}</span>
      </span>
    </Show>
  )
}

function Card(props: {readonly children: JSX.Element}): JSX.Element {
  const {deps, drawn} = useDesignLayer()
  const at = createMemo(() => cardAt({box: drawn().box, card: {w: CARD_WIDTH, h: CARD_HEIGHT}, view: deps.viewport()}))

  return (
    <div class={CARD_STYLE} style={{left: px(at().x), top: px(at().y)}}>
      {props.children}
    </div>
  )
}

function Identity(): JSX.Element {
  const {drawn} = useDesignLayer()
  const tones = () => LAYER_TONES[drawn().layer]

  return (
    <>
      <div class="flex gap-1.5 items-center">
        <span class={`rounded-pill shrink-0 size-2 ${tones().dot}`} />
        <span class={`text-xs tracking-chat-caps font-semibold uppercase ${tones().text}`}>
          {LAYER_LABEL[drawn().layer]}
        </span>
        <span class="text-sm color-base flex-1 min-w-0 truncate">{drawn().name ?? '(unnamed)'}</span>
      </div>
      <div class={KEY_STYLE}>{drawn().key}</div>
    </>
  )
}

function Detail(props: {readonly children: JSX.Element}): JSX.Element {
  return <div class={DETAIL_STYLE}>{props.children}</div>
}

function Causes(): JSX.Element {
  const {deps, drawn} = useDesignLayer()
  const findings = createMemo(() => deps.findingsAt(drawn()))

  return (
    <Show when={findings().length > 0}>
      <div class="pt-1.5 border-t border-base flex flex-col gap-0.5">
        <For each={findings().slice(0, CAUSES_SHOWN)}>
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
        <Show when={findings().length > CAUSES_SHOWN}>
          <div class="text-xs color-faint">{`and ${String(findings().length - CAUSES_SHOWN)} more at this node`}</div>
        </Show>
      </div>
    </Show>
  )
}

export const DesignLayer = {Root, Box: LayerBox, Label, Card, Identity, Detail, Causes}

function Fact(props: {readonly name: string; readonly children: JSX.Element}): JSX.Element {
  return (
    <div class={ROW}>
      <span class="color-faint shrink-0">{props.name}</span>
      <span class="color-base min-w-0 break-words">{props.children}</span>
    </div>
  )
}

function PairFacts(props: {readonly node: PairedNodeView}): JSX.Element {
  return (
    <>
      <Show when={props.node.state !== null}>
        <Fact name="pair">
          {props.node.state}
          <Show when={props.node.confidence !== null}>
            {` · confidence ${(props.node.confidence ?? 0).toFixed(2)} · margin ${(props.node.margin ?? 0).toFixed(2)}`}
          </Show>
        </Fact>
      </Show>
      <Show when={props.node.pairedTo !== null}>
        <Fact name="page">{props.node.pairedTo}</Fact>
      </Show>
      <Show when={props.node.reason !== null}>
        <Fact name="by">{props.node.reason}</Fact>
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

const ghostSaid = (node: FomNodeView): string => (node.state === 'orphan' ? ORPHANED : UNNAMED_BY_ANY_ROW)

function DesignFacts(props: {
  readonly deps: LayerDeps
  readonly drawn: Drawn
  readonly node: FomNodeView
}): JSX.Element {
  return (
    <>
      <Show when={props.node.stated !== null}>
        <Fact name="states">
          {`${String(Math.round(props.node.stated?.w ?? 0))}×${String(Math.round(props.node.stated?.h ?? 0))} at ${String(Math.round(props.node.stated?.x ?? 0))},${String(Math.round(props.node.stated?.y ?? 0))}`}
        </Fact>
      </Show>
      <Show when={props.drawn.ghost}>
        <Fact name="built">{ghostSaid(props.node)}</Fact>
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
      <PairFacts node={props.node} />
      <Show when={props.node.sourceKey !== null}>
        <Fact name="source">{props.node.sourceKey}</Fact>
      </Show>
      <Show when={props.node.unitKey !== null}>
        <Fact name="unit">{props.node.unitKey}</Fact>
      </Show>
      <Show when={props.node.text !== null}>
        <Fact name="text">{shortened(props.node.text, TEXT_SHOWN)}</Fact>
      </Show>
    </>
  )
}

function PageFacts(props: {readonly drawn: Drawn; readonly node: DomNodeView}): JSX.Element {
  return (
    <>
      <Fact name="box">
        {`${String(Math.round(props.drawn.box.w))}×${String(Math.round(props.drawn.box.h))} on the page now`}
      </Fact>
      <Show when={props.node.text !== null}>
        <Fact name="text">{shortened(props.node.text, TEXT_SHOWN)}</Fact>
      </Show>
      <Show when={props.node.unitKey !== null}>
        <Fact name="unit">{props.node.unitKey}</Fact>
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
                  <span class="color-base font-mono min-w-0 truncate">{shortened(won.value, VALUE_SHOWN)}</span>
                </div>
                <div
                  class={KEY_STYLE}
                >{`${won.selector ?? 'this element alone'} · ${shortened(won.sheet, SELECTOR_SHOWN) ?? 'an unnamed sheet'}`}</div>
              </div>
            )}
          </For>
        </>
      )}
    </Show>
  )
}

function ComponentFacts(props: {
  readonly drawn: Drawn
  readonly node: ComNodeView
  readonly instances: number
}): JSX.Element {
  return (
    <>
      <Show when={props.drawn.name !== null}>
        <Fact name="renders">{`<${props.drawn.name ?? ''}>`}</Fact>
      </Show>
      <Show when={props.node.sourceKey !== null}>
        <Fact name="authored">
          {`${props.node.sourceKey ?? ''} · ${String(props.instances)} instances of that site are drawn here`}
        </Fact>
      </Show>
      <PairFacts node={props.node} />
      <Show when={props.node.sourceKey !== null}>
        <Fact name="source">{props.node.sourceKey}</Fact>
      </Show>
    </>
  )
}

const NOT_A_SITE =
  'the key of this node is the route it was read on rather than a place in a file, so it names no module and no line of its own'

const NO_INSTANCE =
  'the page built nothing from this site in this revision, so no element carries it and no box is drawn on the page for it'

const ONE_INSTANCE = 'the page built one element from this site, and this box is that element'

const UNNAMED_BY_A_DESIGN_NODE = 'no design node of this revision was paired with this site by name'

const instancedSaid = (node: SrcNodeView): string => {
  if (node.instances === NO_INSTANCES) return NO_INSTANCE
  if (node.instances === ONE_ELEMENT) return ONE_INSTANCE
  return `the page built ${String(node.instances)} elements from this one site, so this box is the first of them, ${node.instanceKey ?? 'unnamed'}, and the rest carry the same source; a site and an element are not one to one and this panel states the count rather than picking a winner`
}

function SourceFacts(props: {readonly node: SrcNodeView}): JSX.Element {
  const at = createMemo(() => readSitePosition(props.node.key))

  return (
    <>
      <Show when={at()} fallback={<Fact name="site">{NOT_A_SITE}</Fact>}>
        {(site) => (
          <>
            <Fact name="module">{site().file}</Fact>
            <Fact name="site">{`line ${String(site().line)}, column ${String(site().column)}`}</Fact>
          </>
        )}
      </Show>
      <Show when={props.node.element !== null}>
        <Fact name="export">{props.node.element}</Fact>
      </Show>
      <Fact name="built">{instancedSaid(props.node)}</Fact>
      <Show when={props.node.namedBy !== null} fallback={<Fact name="named">{UNNAMED_BY_A_DESIGN_NODE}</Fact>}>
        <Fact name="named">{props.node.namedBy}</Fact>
      </Show>
      <Show when={props.node.reason !== null}>
        <Fact name="by">{props.node.reason}</Fact>
      </Show>
    </>
  )
}

function SourceCard(props: {readonly deps: LayerDeps; readonly drawn: Drawn; readonly node: SrcNodeView}): JSX.Element {
  return (
    <DesignLayer.Root deps={props.deps} drawn={props.drawn}>
      <DesignLayer.Card>
        <DesignLayer.Identity />
        <DesignLayer.Detail>
          <SourceFacts node={props.node} />
        </DesignLayer.Detail>
        <DesignLayer.Causes />
      </DesignLayer.Card>
    </DesignLayer.Root>
  )
}

function DesignCard(props: {readonly deps: LayerDeps; readonly drawn: Drawn; readonly node: FomNodeView}): JSX.Element {
  return (
    <DesignLayer.Root deps={props.deps} drawn={props.drawn}>
      <DesignLayer.Card>
        <DesignLayer.Identity />
        <DesignLayer.Detail>
          <DesignFacts deps={props.deps} drawn={props.drawn} node={props.node} />
        </DesignLayer.Detail>
        <DesignLayer.Causes />
      </DesignLayer.Card>
    </DesignLayer.Root>
  )
}

function PageCard(props: {readonly deps: LayerDeps; readonly drawn: Drawn; readonly node: DomNodeView}): JSX.Element {
  return (
    <DesignLayer.Root deps={props.deps} drawn={props.drawn}>
      <DesignLayer.Card>
        <DesignLayer.Identity />
        <DesignLayer.Detail>
          <PageFacts drawn={props.drawn} node={props.node} />
        </DesignLayer.Detail>
        <DesignLayer.Causes />
      </DesignLayer.Card>
    </DesignLayer.Root>
  )
}

function PaintedCard(props: {
  readonly deps: LayerDeps
  readonly drawn: Drawn
  readonly node: CssomNodeView
}): JSX.Element {
  return (
    <DesignLayer.Root deps={props.deps} drawn={props.drawn}>
      <DesignLayer.Card>
        <DesignLayer.Identity />
        <DesignLayer.Detail>
          <PairFacts node={props.node} />
          <PaintedFacts painted={props.deps.painted()?.get(props.node.key)} />
        </DesignLayer.Detail>
        <DesignLayer.Causes />
      </DesignLayer.Card>
    </DesignLayer.Root>
  )
}

function ComponentCard(props: {
  readonly deps: LayerDeps
  readonly drawn: Drawn
  readonly node: ComNodeView
}): JSX.Element {
  const instances = () => props.deps.components().get(props.node.sourceKey ?? props.drawn.name ?? '') ?? NO_INSTANCES

  return (
    <DesignLayer.Root deps={props.deps} drawn={props.drawn}>
      <DesignLayer.Card>
        <DesignLayer.Identity />
        <DesignLayer.Detail>
          <ComponentFacts drawn={props.drawn} node={props.node} instances={instances()} />
        </DesignLayer.Detail>
        <DesignLayer.Causes />
      </DesignLayer.Card>
    </DesignLayer.Root>
  )
}

export function DesignLayerCard(props: {readonly deps: LayerDeps; readonly drawn: Drawn}): JSX.Element {
  const node = () => props.drawn.node

  return (
    <Switch>
      <Match when={readDesignNode(node())}>
        {(design) => <DesignCard deps={props.deps} drawn={props.drawn} node={design()} />}
      </Match>
      <Match when={readPageNode(node())}>
        {(page) => <PageCard deps={props.deps} drawn={props.drawn} node={page()} />}
      </Match>
      <Match when={readPaintedNode(node())}>
        {(painted) => <PaintedCard deps={props.deps} drawn={props.drawn} node={painted()} />}
      </Match>
      <Match when={readInstanceNode(node())}>
        {(instance) => <ComponentCard deps={props.deps} drawn={props.drawn} node={instance()} />}
      </Match>
      <Match when={readSourceNode(node())}>
        {(source) => <SourceCard deps={props.deps} drawn={props.drawn} node={source()} />}
      </Match>
    </Switch>
  )
}
