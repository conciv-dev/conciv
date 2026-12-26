import {For, Show, createMemo, type JSX} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import type {FindingFacts} from '../model/row.js'
import type {Placed} from '../pairing/geometry.js'
import type {Drawn, DrawOutput} from './overlay-draw-machine.js'
import {
  readDesignNode,
  readPairedNode,
  type OverlayLayer,
  type OverlayNode,
  type OverlayRevision,
  type OverlayStanding,
  type Scene,
} from './overlay-rpc.js'
import {EVERY_LAYER, setLayer, type LayerFlags, type OverlayHeld, type OverlayStandingHeld} from './overlay-state.js'
import {LAYER_LABEL, LAYER_TONES} from './overlay-tones.js'
import {
  overlayTreeIndex,
  overlayTreeRows,
  treeBranchKin,
  treeBranchRoots,
  treeOpenedTo,
  type TreeBranch,
  type TreeIndex,
  type TreeReach,
  type TreeRow,
} from './overlay-tree-machine.js'
import {fellBackSaid} from './overlay-unvoted.js'

export type PanelDeps = {
  readonly ui: InternalUi
  readonly held: OverlayHeld
  readonly drawn: () => DrawOutput
  readonly nodes: () => readonly OverlayNode[]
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

const standingSaid = (standing: OverlayStanding): string =>
  standing.stands === 'unmoved' ? UNMOVED_SAID : standing.reason

const SCALE_DIGITS = 2

const ON_PARTNERS =
  'A box that rests on a partner is drawn at the size that element is drawn at, read from that pair alone.'

const PLACES_NOTHING =
  'The pairs voted a scale that places nothing, the page having built a partner for every design node.'

const agreedSaid = (placed: Placed): string =>
  `${String(placed.sizing.voted)} of ${String(placed.sizing.of)} pairs agreed on a scale, and ${String(placed.shift.voted)} of ${String(placed.shift.of)} on where the design canvas sits.`

const projectedSaid = (drawn: DrawOutput): string =>
  drawn.projected === NONE
    ? PLACES_NOTHING
    : `A projected box is drawn from the pairs as a whole, at ×${drawn.projectedScale.toFixed(SCALE_DIGITS)} of the size the design states.`

const placedSaid = (input: {readonly placed: Placed; readonly drawn: DrawOutput}): readonly string[] => [
  ON_PARTNERS,
  projectedSaid(input.drawn),
  agreedSaid(input.placed),
  ...fellBackSaid(input.placed),
]

const drawnSaid = (drawn: DrawOutput): readonly string[] => [
  `${String(drawn.placedOnPartners)} design boxes are drawn on the page element each is paired with, and ${String(drawn.projected)} are projected from the design canvas because the page built no partner for them.`,
  `${String(drawn.departing)} of the paired ones are built to other proportions than the design states, so a box sized to its element's width does not reach that element's height.`,
]

const collapsedSaid = (collapsed: DrawOutput['collapsed']): readonly string[] => [
  `${String(collapsed.nodes.length)} design frames paint nothing and position nothing, so no box is drawn for them and their children carry the picture.`,
  `${String(collapsed.paints)} are drawn because they paint something and ${String(collapsed.positions)} because they state the padding, gap, wrap or alignment their children lay out by.`,
]

function Said(props: {readonly said: readonly string[]; readonly tone: string}): JSX.Element {
  return (
    <div class={`flex flex-col gap-1 min-w-0 ${props.tone}`}>
      <For each={props.said}>{(one) => <span>{one}</span>}</For>
    </div>
  )
}

const UNREAD_STATES =
  'design nodes whose own statements the design door could not answer, so each is drawn rather than collapsed'

const checkedSaid = (standing: OverlayStanding): string | null =>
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

function Standing(props: {readonly ui: InternalUi; readonly standing: OverlayStandingHeld}): JSX.Element {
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
      <span class={HEADING}>What is drawn</span>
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

const ROW_SIZE = 24

const TREE =
  'max-h-56 rounded-md border border-base bg-sunken p-1 text-xs color-base [&_[data-selected]]:bg-active [&_[data-selected]]:color-base'

const REACH_SAID: Readonly<Record<TreeReach, string | null>> = {
  root: null,
  child: null,
  design: 'design',
  element: 'element',
  painted: 'painted',
  source: 'source',
}

const NO_LAYER_SAID = 'Every layer is switched off above, so this tree names nothing; switch one on.'

const NO_NODE_SAID =
  'This revision names no node at all, so there is nothing to walk; what is not drawn, below, says why.'

const NO_ROOT_SAID = 'This revision names no node in the layers switched on above.'

const nothingSaid = (input: {readonly layers: LayerFlags; readonly nodes: number}): string => {
  if (!EVERY_LAYER.some((layer) => input.layers[layer])) return NO_LAYER_SAID
  return input.nodes === NONE ? NO_NODE_SAID : NO_ROOT_SAID
}

const pairSaid = (node: OverlayNode): string | null => {
  const paired = readPairedNode(node)
  if (paired === null) return null
  if (paired.pairedTo === null) return 'unpaired'
  return paired.state === null || paired.state === 'matched' ? null : paired.state
}

const rowTitle = (row: TreeBranch): string => `${LAYER_TONES[row.layer].title} · ${row.key}`

type TreeWalk = {
  readonly roots: readonly TreeBranch[]
  readonly children: (row: TreeBranch) => readonly TreeBranch[]
  readonly line: (row: TreeBranch) => JSX.Element
}

const pickedDrawn = (rows: readonly TreeRow[], value: readonly string[]): string | null => {
  const [first] = value
  if (first === undefined) return null
  return rows.find((row) => row.id === first)?.drawn ?? null
}

function treeLine(row: TreeBranch): JSX.Element {
  const reach = REACH_SAID[row.reach]
  const pair = pairSaid(row.node)
  return (
    <span class="flex gap-1 min-w-0 w-full items-center" title={rowTitle(row)}>
      <span class={`rounded-pill shrink-0 size-1.5 ${LAYER_TONES[row.layer].dot}`} />
      {reach === null ? null : <span class="color-faint shrink-0">{reach}</span>}
      <span class="flex-1 min-w-0 truncate">{row.name ?? row.key}</span>
      {pair === null ? null : <span class="color-warning shrink-0">{pair}</span>}
      {row.node.violated > NONE ? <span class="rounded-pill bg-error shrink-0 size-1.5" /> : null}
    </span>
  )
}

const treeWalked = (index: TreeIndex): TreeWalk => {
  const held = new Map<string, TreeBranch>()
  const kin = new Map<string, readonly TreeBranch[]>()
  const kept = (row: TreeBranch): TreeBranch => {
    const found = held.get(row.id)
    if (found !== undefined) return found
    held.set(row.id, row)
    return row
  }
  const children = (row: TreeBranch): readonly TreeBranch[] => {
    const found = kin.get(row.id)
    if (found !== undefined) return found
    const born = treeBranchKin({index, of: row}).map(kept)
    kin.set(row.id, born)
    return born
  }
  const lines = new Map<string, JSX.Element>()
  const line = (row: TreeBranch): JSX.Element => {
    const found = lines.get(row.id)
    if (found !== undefined) return found
    const born = treeLine(row)
    lines.set(row.id, born)
    return born
  }
  return {roots: treeBranchRoots(index).map(kept), children, line}
}

function Tree(props: {readonly deps: PanelDeps}): JSX.Element {
  const index = createMemo(() => overlayTreeIndex({nodes: props.deps.nodes(), layers: props.deps.held.state.layers}))
  const walk = createMemo(() => treeWalked(index()))
  const roots = createMemo(() => walk().roots)
  const rows = createMemo(() => overlayTreeRows({index: index(), expanded: props.deps.held.state.expanded}).rows)
  const selected = createMemo(() => {
    const at = props.deps.held.state.hovered ?? props.deps.held.state.pinned
    return at === null
      ? []
      : rows()
          .filter((row) => row.drawn === at)
          .map((row) => row.id)
  })

  createKeyed(
    () => props.deps.held.state.hovered ?? props.deps.held.state.pinned ?? undefined,
    (drawn) =>
      props.deps.held.write({
        expanded: treeOpenedTo({index: index(), expanded: props.deps.held.state.expanded, drawn}),
      }),
  )

  return (
    <div class={SECTION}>
      <span class={HEADING}>Layers</span>
      <Show
        when={roots().length > NONE}
        fallback={
          <span class="text-xs color-muted">
            {nothingSaid({layers: props.deps.held.state.layers, nodes: props.deps.nodes().length})}
          </span>
        }
      >
        <props.deps.ui.TreeView
          label="Layers of this page"
          class={TREE}
          rows={roots()}
          rowSize={ROW_SIZE}
          readKey={(row) => row.id}
          readChildren={(row) => walk().children(row)}
          readText={(row) => row.name ?? row.key}
          expandedValue={[...props.deps.held.state.expanded]}
          onExpandedChange={(value) => props.deps.held.write({expanded: new Set(value)})}
          selectedValue={selected()}
          onSelectionChange={(value) => props.deps.held.write({pinned: pickedDrawn(rows(), value)})}
          onRowEnter={(row) => props.deps.held.write({hovered: row.drawn})}
          onRowLeave={() => props.deps.held.write({hovered: null})}
        >
          {(row) => walk().line(row)}
        </props.deps.ui.TreeView>
        <span class="text-xs color-faint">
          {`${String(rows().length)} rows open, from ${String(roots().length)} roots`}
        </span>
      </Show>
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
          description="Hover a row of the tree above or a rectangle on the page to read it, click one to keep it here."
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
          <Said said={drawnSaid(props.deps.drawn())} tone="color-muted" />
        </div>
        <div class={ROW}>
          <span class={`shrink-0 ${LAYER_TONES.fom.text}`}>{`${String(collapsed().nodes.length)} FOM`}</span>
          <Said said={collapsedSaid(collapsed())} tone="color-muted" />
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
              <Said said={placedSaid({placed: placed(), drawn: props.deps.drawn()})} tone="text-xs color-faint" />
            )}
          </Show>
        </div>
      </Show>
      <Standing ui={props.deps.ui} standing={props.deps.held.state.standing} />
      <Layers deps={props.deps} />
      <Tree deps={props.deps} />
      <Pinned deps={props.deps} />
      <Notes deps={props.deps} />
    </div>
  )
}
