import {For, Show, createMemo, type JSX} from 'solid-js'
import type {Ui} from '@conciv/frontend-plugin-api'
import type {FindingFacts} from '../model/row.js'
import type {Placed} from '../pairing/geometry.js'
import type {Drawn, DrawOutput} from './overlay-draw-machine.js'
import {
  readDesignNode,
  readPairedNode,
  type OverlayLayer,
  type OverlayRevision,
  type Scene,
  type Standing,
} from './overlay-rpc.js'
import {EVERY_LAYER, setLayer, type OverlayHeld, type StandingHeld} from './overlay-state.js'
import {LAYER_LABEL, LAYER_TONES} from './overlay-tones.js'

export type PanelDeps = {
  readonly ui: Ui
  readonly held: OverlayHeld
  readonly drawn: () => DrawOutput
  readonly scene: () => Scene | null
  readonly registration: () => Placed | null
  readonly focused: () => Drawn | null
  readonly findingsAt: (drawn: Drawn) => readonly FindingFacts[]
  readonly collapsedOver: (drawn: Drawn) => readonly Drawn[]
  readonly reload: () => void
  readonly openSource: ((input: {readonly file: string; readonly line: number}) => void) | null
}

const SECTION = 'flex flex-col gap-1.5'

const HEADING = 'text-xs font-semibold tracking-chat-caps uppercase color-faint'

const CARD = 'flex flex-col gap-1 rounded-md border border-base bg-sunken p-2'

const ROW = 'flex items-baseline gap-1.5 text-xs'

const NONE = 0

const CAUSES_SHOWN = 12

const VERDICT_TONE: Readonly<Record<string, 'success' | 'danger' | 'neutral'>> = {
  honoured: 'success',
  violated: 'danger',
  advisory: 'neutral',
}

const STANDING_TONE: Readonly<Record<string, 'info' | 'success' | 'warn' | 'danger'>> = {
  unmoved: 'success',
  moved: 'danger',
  superseded: 'warn',
  unchecked: 'warn',
  unpaired: 'warn',
}

const STANDING_TITLE: Readonly<Record<string, string>> = {
  unmoved: 'The page still matches this pairing',
  moved: 'The page has moved under this pairing',
  superseded: 'This revision is history',
  unchecked: 'Not checked against the page as it stands now',
  unpaired: 'Nothing is paired on this route',
}

const UNMOVED_SAID =
  'every key, fingerprint and content the pairing was settled against is still on this page where it was read, so these boxes describe the page this pairing names'

const standingSaid = (standing: Standing): string => (standing.stands === 'unmoved' ? UNMOVED_SAID : standing.reason)

const SCALE_DIGITS = 2

const ANCHORED = 'rests on the page element that anchors the design'

const UNVOTED_SCALE =
  'no scale had votes enough to clear, so a projected box is sized by the one pair that anchors the design'

const UNTOUCHED = 'and that touches none of the boxes drawn on a partner'

const fellBackSaid = (placed: Placed): string | null => {
  if (!placed.sizing.took) return `${UNVOTED_SCALE}, ${UNTOUCHED}`
  if (!placed.shift.took) return `the offset vote did not clear, so a projected box ${ANCHORED}, ${UNTOUCHED}`
  return null
}

const ON_PARTNERS = 'each drawn at the size the element it is paired with is drawn at, read from that pair alone'

const PLACES_NOTHING =
  'and the pairs voted a scale that places nothing, the page having built a partner for every design node'

const agreedSaid = (placed: Placed): string =>
  `${String(placed.sizing.voted)} of ${String(placed.sizing.of)} pairs agreeing on a scale and ${String(placed.shift.voted)} of ${String(placed.shift.of)} on where the design canvas sits`

const projectedSaid = (input: {readonly placed: Placed; readonly drawn: DrawOutput}): string => {
  const {drawn, placed} = input
  if (drawn.projected === NONE) return PLACES_NOTHING
  return `and the ${String(drawn.projected)} the page built no partner for are drawn from the pairs as a whole, at ×${drawn.projectedScale.toFixed(SCALE_DIGITS)} of the size the design states, with ${agreedSaid(placed)}`
}

const placedSaid = (input: {readonly placed: Placed; readonly drawn: DrawOutput}): string => {
  const said = `${String(input.drawn.placedOnPartners)} design boxes rest on a partner, ${ON_PARTNERS}, ${projectedSaid(input)}`
  const fell = fellBackSaid(input.placed)
  return fell === null ? said : `${said}, and ${fell}`
}

const drawnSaid = (drawn: DrawOutput): string =>
  `${String(drawn.placedOnPartners)} design boxes drawn on the page element each is paired with, ${String(drawn.projected)} projected from the design canvas because the page built no partner for them, and ${String(drawn.departing)} of the paired ones are built to other proportions than the design states, so a box sized to its element's width does not reach that element's height`

const collapsedSaid = (collapsed: DrawOutput['collapsed']): string =>
  `${String(collapsed.nodes.length)} design frames paint nothing and position nothing, so no box is drawn for them and their children carry the picture; ${String(collapsed.paints)} are drawn because they paint something and ${String(collapsed.positions)} because they state the padding, gap, wrap or alignment their children lay out by`

const UNREAD_STATES =
  'design nodes whose own statements the design door could not answer, so each is drawn rather than collapsed'

const checkedSaid = (standing: Standing): string | null =>
  'at' in standing
    ? `read against this page laid out at ${String(standing.at)}px, whatever width this window is at`
    : null

const whenRevision = (revision: OverlayRevision): string => {
  const reported = revision.deltasReported
  const violated = revision.deltasViolated
  const scored =
    reported === null || violated === null ? 'unscored' : `${String(violated)} of ${String(reported)} violated`
  return `#${revision.revision} · ${String(revision.pairsMatched)} matched · ${scored}`
}

function Standing(props: {readonly ui: Ui; readonly standing: StandingHeld}): JSX.Element {
  return (
    <>
      <Show when={props.standing.status === 'checking'}>
        <props.ui.Loading title="Reading whether the page still matches" />
      </Show>
      <Show when={props.standing.status === 'failed' ? props.standing : null}>
        {(failed) => (
          <props.ui.Callout title="The standing of this pairing could not be read" tone="danger">
            {failed().reason}
          </props.ui.Callout>
        )}
      </Show>
      <Show when={props.standing.status === 'read' ? props.standing.standing : null}>
        {(standing) => (
          <props.ui.Callout
            title={STANDING_TITLE[standing().stands] ?? standing().stands}
            tone={STANDING_TONE[standing().stands]}
          >
            <div class="flex flex-col gap-1">
              <span>{standingSaid(standing())}</span>
              <Show when={checkedSaid(standing())}>{(said) => <span class="color-faint">{said()}</span>}</Show>
            </div>
          </props.ui.Callout>
        )}
      </Show>
    </>
  )
}

function Layers(props: {readonly deps: PanelDeps}): JSX.Element {
  const counted = createMemo(() => {
    const tally = new Map<OverlayLayer, number>()
    for (const one of props.deps.drawn().drawn) tally.set(one.layer, (tally.get(one.layer) ?? NONE) + 1)
    return tally
  })

  return (
    <div class={SECTION}>
      <span class={HEADING}>Layers</span>
      <For each={EVERY_LAYER}>
        {(layer) => (
          <div class="flex gap-2 items-center">
            <span class={`rounded-pill shrink-0 size-2 ${LAYER_TONES[layer].dot}`} />
            <div class="flex-1 min-w-0">
              <props.deps.ui.Switch
                checked={props.deps.held.state.layers[layer]}
                onChange={(on) => setLayer(props.deps.held, layer, on)}
                label={LAYER_TONES[layer].title}
              />
            </div>
            <span class="text-xs color-faint shrink-0 tabular-nums">{String(counted().get(layer) ?? NONE)}</span>
          </div>
        )}
      </For>
    </div>
  )
}

function Cause(props: {readonly deps: PanelDeps; readonly finding: FindingFacts}): JSX.Element {
  const place = () =>
    props.finding.sourceFile === null || props.finding.sourceLine === null
      ? null
      : {file: props.finding.sourceFile, line: props.finding.sourceLine}

  return (
    <div class={CARD}>
      <div class="flex gap-1.5 items-center">
        <props.deps.ui.Chip
          value={props.finding.verdict ?? props.finding.answered}
          tone={VERDICT_TONE[props.finding.verdict ?? ''] ?? 'neutral'}
          compact
        />
        <span class="text-sm color-base flex-1 min-w-0 truncate">{props.finding.kind}</span>
        <Show when={props.finding.stands !== null}>
          <span class="text-xs color-faint shrink-0">{props.finding.stands}</span>
        </Show>
      </div>
      <Show when={props.finding.because !== null}>
        <div class={ROW}>
          <span class="color-faint shrink-0">absent</span>
          <span class="color-base min-w-0">{props.finding.because}</span>
        </div>
      </Show>
      <Show when={props.finding.observed !== null}>
        <div class={ROW}>
          <span class="color-faint shrink-0">observed</span>
          <span class="color-base font-mono min-w-0 truncate">{props.finding.observed}</span>
        </div>
      </Show>
      <div class={ROW}>
        <span class="color-faint shrink-0">states</span>
        <span class="color-base font-mono min-w-0 truncate">{JSON.stringify(props.finding.states)}</span>
      </div>
      <div class={ROW}>
        <span class="color-faint shrink-0">widths</span>
        <span class="color-base min-w-0">{`${String(props.finding.widthFrom)}–${String(props.finding.widthTo)}px`}</span>
      </div>
      <Show
        when={place()}
        fallback={
          <div class={ROW}>
            <span class="color-faint">place</span>
            <span class="color-base">{props.finding.placed}</span>
          </div>
        }
      >
        {(at) => (
          <Show
            when={props.deps.openSource}
            fallback={<span class="text-xs color-faint font-mono truncate">{`${at().file}:${String(at().line)}`}</span>}
          >
            {(open) => (
              <props.deps.ui.Button
                variant="ghost-muted"
                size="small"
                icon="external-link"
                onClick={() => open()(at())}
              >
                {`${at().file}:${String(at().line)}`}
              </props.deps.ui.Button>
            )}
          </Show>
        )}
      </Show>
    </div>
  )
}

function Pinned(props: {readonly deps: PanelDeps}): JSX.Element {
  const findings = createMemo(() => {
    const drawn = props.deps.focused()
    return drawn === null ? [] : props.deps.findingsAt(drawn)
  })

  return (
    <Show
      when={props.deps.focused()}
      fallback={
        <props.deps.ui.Empty
          title="Nothing picked"
          description="Hover a rectangle on the page to read it, click one to keep it here."
        />
      }
    >
      {(drawn) => (
        <div class={SECTION}>
          <div class="flex gap-1.5 items-center">
            <span class={`rounded-pill shrink-0 size-2 ${LAYER_TONES[drawn().layer].dot}`} />
            <span class={`text-xs tracking-chat-caps font-semibold uppercase ${LAYER_TONES[drawn().layer].text}`}>
              {LAYER_LABEL[drawn().layer]}
            </span>
            <span class="color-base flex-1 min-w-0 truncate">{drawn().name ?? '(unnamed)'}</span>
          </div>
          <span class="text-xs color-faint font-mono break-all">{drawn().key}</span>
          <Show when={props.deps.collapsedOver(drawn()).length > NONE}>
            <span class={HEADING}>Collapsed frames around it</span>
            <div class="flex flex-wrap gap-1">
              <For each={props.deps.collapsedOver(drawn())}>
                {(over) => (
                  <props.deps.ui.Button
                    variant="ghost-muted"
                    size="small"
                    onClick={() => props.deps.held.write({pinned: over.id, hovered: null})}
                  >
                    {over.name ?? over.key}
                  </props.deps.ui.Button>
                )}
              </For>
            </div>
          </Show>
          <Show when={readDesignNode(drawn().node)?.states ?? null}>
            {(states) => (
              <div class={ROW}>
                <span class="color-faint shrink-0">states</span>
                <span class="color-base">{states()}</span>
              </div>
            )}
          </Show>
          <Show when={readPairedNode(drawn().node)?.state ?? null}>
            {(state) => (
              <div class={ROW}>
                <span class="color-faint shrink-0">pair</span>
                <span class="color-base">{`${state()} · ${drawn().node.reason ?? 'no reason recorded'}`}</span>
              </div>
            )}
          </Show>
          <Show
            when={findings().length > 0}
            fallback={<span class="text-xs color-faint">No finding was reported at this node.</span>}
          >
            <span class={HEADING}>{`${String(findings().length)} findings here`}</span>
            <For each={findings().slice(NONE, CAUSES_SHOWN)}>
              {(finding) => <Cause deps={props.deps} finding={finding} />}
            </For>
          </Show>
        </div>
      )}
    </Show>
  )
}

const unseenSaid = (unseen: number): string =>
  `${String(unseen)} elements on this page carry a key no row of this revision names, so nothing is drawn on them`

function Notes(props: {readonly deps: PanelDeps}): JSX.Element {
  const missing = createMemo(() => props.deps.drawn().missing)
  const unread = createMemo(() => props.deps.scene()?.unread ?? [])
  const unseen = createMemo(() => props.deps.drawn().unseen)
  const collapsed = createMemo(() => props.deps.drawn().collapsed)

  return (
    <div class={SECTION}>
      <span class={HEADING}>What is not drawn</span>
      <Show when={props.deps.held.state.layers.fom}>
        <div class={ROW}>
          <span class={`shrink-0 ${LAYER_TONES.fom.text}`}>placed</span>
          <span class="color-muted min-w-0">{drawnSaid(props.deps.drawn())}</span>
        </div>
        <div class={ROW}>
          <span class={`shrink-0 ${LAYER_TONES.fom.text}`}>{`${String(collapsed().nodes.length)} FOM`}</span>
          <span class="color-muted min-w-0">{collapsedSaid(collapsed())}</span>
        </div>
        <Show when={collapsed().unread > NONE}>
          <div class={ROW}>
            <span class="color-warning shrink-0">{`${String(collapsed().unread)} FOM`}</span>
            <span class="color-muted min-w-0">{UNREAD_STATES}</span>
          </div>
        </Show>
      </Show>
      <Show when={missing().length > NONE || unread().length > NONE || unseen() > NONE}>
        <>
          <For each={unread()}>
            {(one) => (
              <div class={ROW}>
                <span class="color-warning shrink-0">{one.about}</span>
                <span class="color-muted min-w-0">{one.reason}</span>
              </div>
            )}
          </For>
          <For each={missing()}>
            {(one) => (
              <div class={ROW}>
                <span
                  class={`shrink-0 ${LAYER_TONES[one.layer].text}`}
                >{`${String(one.nodes)} ${LAYER_LABEL[one.layer]}`}</span>
                <span class="color-muted min-w-0">{one.why}</span>
              </div>
            )}
          </For>
          <Show when={unseen() > NONE}>
            <div class={ROW}>
              <span class="color-faint shrink-0">page</span>
              <span class="color-muted min-w-0">{unseenSaid(unseen())}</span>
            </div>
          </Show>
        </>
      </Show>
    </div>
  )
}

export function DesignOverlayPanel(props: {readonly deps: PanelDeps}): JSX.Element {
  const revisions = createMemo(() => props.deps.scene()?.revisions ?? [])
  const width = createMemo(() => props.deps.scene()?.width ?? null)

  return (
    <div class="p-3 flex flex-col gap-3 h-full overflow-y-auto">
      <div class="flex gap-2 items-center">
        <div class="flex-1 min-w-0">
          <props.deps.ui.Switch
            checked={props.deps.held.state.on}
            onChange={(on) => props.deps.held.write({on})}
            label="Draw it on the page"
          />
        </div>
        <props.deps.ui.Tooltip value="Read the page and the store again">
          <props.deps.ui.IconButton icon="rotate-cw" label="Reload" onClick={props.deps.reload} />
        </props.deps.ui.Tooltip>
      </div>
      <Show when={props.deps.held.state.scene.status === 'loading'}>
        <props.deps.ui.Loading title="Reading what the pairing knows" />
      </Show>
      <Show when={props.deps.held.state.scene.status === 'failed' ? props.deps.held.state.scene : null}>
        {(failed) => (
          <props.deps.ui.Callout title="The store could not be read" tone="danger">
            {failed().reason}
          </props.deps.ui.Callout>
        )}
      </Show>
      <Show when={revisions().length > NONE}>
        <div class={SECTION}>
          <span class={HEADING}>Revision</span>
          <props.deps.ui.Select
            label="Revision"
            options={revisions().map((revision) => ({value: revision.revision, label: whenRevision(revision)}))}
            value={props.deps.scene()?.revision ?? undefined}
            onChange={(revision) => props.deps.held.write({revision, pinned: null, hovered: null})}
          />
          <Show when={width()}>
            {(served) => (
              <span class="text-xs color-faint">
                {`read over ${String(served().from)}–${String(served().to)}px, drawn at ${String(served().asked)}px`}
              </span>
            )}
          </Show>
          <Show when={props.deps.registration()}>
            {(placed) => (
              <span class="text-xs color-faint">{placedSaid({placed: placed(), drawn: props.deps.drawn()})}</span>
            )}
          </Show>
        </div>
      </Show>
      <Standing ui={props.deps.ui} standing={props.deps.held.state.standing} />
      <Layers deps={props.deps} />
      <Pinned deps={props.deps} />
      <Notes deps={props.deps} />
    </div>
  )
}
