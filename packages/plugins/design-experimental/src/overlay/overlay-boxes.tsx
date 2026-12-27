import {createMemo, For, Match, onCleanup, Show, Switch as Choose, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {render} from 'solid-js/web'
import {createKeyed, Panel, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import {followLivePage, type LiveRects} from './live-page.js'
import {overlayBoxes, saidAbout, type DrawnBox} from './overlay-boxes-machine.js'
import {readBoxesScene, type SceneHeld} from './overlay-boxes-scene.js'
import {
  pictureHeld,
  readNodePicture,
  releasePicture,
  type PictureHeld,
  type PictureTaken,
} from './overlay-picture-held.js'
import {revisedByRoute, revisionOnThisRoute} from './overlay-revised.js'
import {type Box, type FomNodeView, type Scene} from './overlay-rpc.js'

const BOXES_PANEL = 'design-boxes'

const BOXES_SHOWN = 'boxes-shown'

const NO_NODES: Scene['nodes'] = []

const NOTHING = 0

const SAID_EXAMPLES = 5

const WATCHING = 'watching'

const INSPECTING = 'inspecting'

const POINTER_STATES = [
  {value: WATCHING, label: 'Watching'},
  {value: INSPECTING, label: 'Inspecting'},
] as const

const BOX_STYLE = 'pointer-events-none absolute border border-primary'

const PICKABLE_STYLE =
  'pointer-events-auto absolute border border-primary cursor-pointer bg-transparent p-0 hover:bg-primary-soft hover:border-primary-hover focus-visible:bg-primary-soft outline-focus'

const PANEL_STYLE = 'flex flex-col gap-2 p-3'

const SAID_STYLE = 'text-xs color-muted'

const FACTS_STYLE = 'flex flex-wrap gap-1'

const SHOT_STYLE = 'flex flex-col gap-1 rounded-md border border-base bg-sunken p-2'

const PICTURE_STYLE = 'max-w-full self-start'

const NODE_STYLE = 'text-xs color-base font-mono break-all'

const READING = 'reading what the pairing knows about this route'

const OFF = 'the boxes are off for this session'

const WATCHING_SAID =
  'the boxes are drawn and take no pointer, so the page under them behaves as if they were not there'

const INSPECTING_SAID =
  'the boxes take hover and click, and the page under them does not; click one to see the design node it stands for'

const NOTHING_PICKED = 'no box has been clicked yet in this state'

const NO_REVISION = 'this route holds no revision to read a picture out of'

const sayUnpaired = (route: string): string =>
  `${route} has not been paired against a design yet, so nothing is drawn; call design_get on this route to pair it`

const sayElsewhere = (route: string): string =>
  `the pairing on ${route} names no element this page builds, so it is a pairing of another region and nothing is drawn`

const sayUnreadable = (reason: string): string => `nothing is drawn because the pairing could not be read: ${reason}`

const sayBox = (input: {readonly name: string | null; readonly key: string}): string =>
  `${input.name ?? 'the design node'} ${input.key}`

const sayScale = (read: PictureTaken): string =>
  read.scale.read === 'scale' ? `${String(Math.round(read.scale.scale * 100) / 100)}x` : 'scale unread'

const sayPixels = (read: PictureTaken): string => `${String(read.width)}x${String(read.height)}px`

const sayBytes = (read: PictureTaken): string => `${String(Math.round(read.bytes / 1024))} kB`

type BoxesHeld = {
  readonly scene: SceneHeld
  readonly rects: LiveRects
  readonly pointer: typeof WATCHING | typeof INSPECTING
  readonly picture: PictureHeld
}

const boxStyle = (box: Box) => ({
  left: `${String(Math.round(box.x))}px`,
  top: `${String(Math.round(box.y))}px`,
  width: `${String(Math.round(box.w))}px`,
  height: `${String(Math.round(box.h))}px`,
})

function DesignBoxes(props: {
  readonly boxes: () => readonly DrawnBox[]
  readonly inspecting: () => boolean
  readonly named: (key: string) => string | null
  readonly picked: (drawn: DrawnBox) => void
}): JSX.Element {
  return (
    <For each={props.boxes()}>
      {(drawn) => (
        <Show
          when={props.inspecting()}
          fallback={<div class={BOX_STYLE} style={boxStyle(drawn.box)} aria-hidden="true" />}
        >
          <button
            type="button"
            class={PICKABLE_STYLE}
            style={boxStyle(drawn.box)}
            aria-label={sayBox({name: props.named(drawn.key), key: drawn.key})}
            onClick={() => props.picked(drawn)}
          />
        </Show>
      )}
    </For>
  )
}

function PictureFacts(props: {readonly ctx: Context; readonly read: PictureTaken}): JSX.Element {
  return (
    <div class={FACTS_STYLE}>
      <props.ctx.ui.Chip
        value={`revision ${props.read.revision}`}
        compact
        tooltip="the run this picture was taken at"
      />
      <props.ctx.ui.Chip value={props.read.region} compact tooltip="the design region it was cropped out of" />
      <props.ctx.ui.Chip value={sayScale(props.read)} compact tooltip="the scale the frame was rendered at" />
      <props.ctx.ui.Chip value={sayPixels(props.read)} compact tooltip="the size of the crop in pixels" />
      <props.ctx.ui.Chip value={sayBytes(props.read)} compact tooltip="the bytes this crop takes" />
    </div>
  )
}

function PictureShown(props: {readonly ctx: Context; readonly held: PictureHeld}): JSX.Element {
  return (
    <Choose fallback={<p class={SAID_STYLE}>{NOTHING_PICKED}</p>}>
      <Match when={props.held.status === 'loading' ? props.held : null}>
        {(loading) => <props.ctx.ui.Loading title={`reading the picture of ${loading().node}`} />}
      </Match>
      <Match when={props.held.status === 'failed' ? props.held : null}>
        {(failed) => (
          <props.ctx.ui.Callout title="this picture could not be read" tone="danger">
            <p class={SAID_STYLE}>{failed().reason}</p>
          </props.ctx.ui.Callout>
        )}
      </Match>
      <Match when={props.held.status === 'none' ? props.held : null}>
        {(none) => (
          <props.ctx.ui.Callout
            title={none().read.pictured === 'unchecked' ? 'no picture was ever made' : 'no picture to show'}
            tone={none().read.pictured === 'unchecked' ? 'info' : 'warn'}
          >
            <p class={NODE_STYLE}>{sayBox({name: none().name, key: none().read.node})}</p>
            <p class={SAID_STYLE}>{none().read.reason}</p>
          </props.ctx.ui.Callout>
        )}
      </Match>
      <Match when={props.held.status === 'shown' ? props.held : null}>
        {(shown) => (
          <div class={SHOT_STYLE}>
            <p class={NODE_STYLE}>{sayBox({name: shown().name, key: shown().read.node})}</p>
            <img
              class={PICTURE_STYLE}
              src={shown().url}
              width={shown().read.width}
              height={shown().read.height}
              alt={`the design of ${sayBox({name: shown().name, key: shown().read.node})}`}
            />
            <PictureFacts ctx={props.ctx} read={shown().read} />
          </div>
        )}
      </Match>
    </Choose>
  )
}

export const installDesignBoxes = (ctx: Context): void => {
  const [shown, showing] = ctx.storage.memory(BOXES_SHOWN, {initial: {on: true}})
  const [held, write] = createStore<BoxesHeld>({
    scene: {status: 'idle'},
    rects: new Map<string, Box>(),
    pointer: WATCHING,
    picture: {status: 'idle', node: null},
  })

  const onThisRoute = (): string => location.pathname

  const landed = revisionOnThisRoute({revised: revisedByRoute(ctx), route: onThisRoute})

  const scene = (): Scene | null => (held.scene.status === 'ready' ? held.scene.scene : null)

  const inspecting = (): boolean => shown.on && held.pointer === INSPECTING

  const drawn = createMemo(() => overlayBoxes({nodes: scene()?.nodes ?? NO_NODES, rects: held.rects}))

  const design = createMemo(() => {
    const nodes = new Map<string, FomNodeView>()
    for (const node of scene()?.nodes ?? NO_NODES) if (node.layer === 'fom') nodes.set(node.key, node)
    return nodes
  })

  const named = (key: string): string | null => design().get(key)?.name ?? null

  const holding = (next: PictureHeld): void => {
    releasePicture(held.picture)
    write({picture: next})
  }

  onCleanup(() => releasePicture(held.picture))

  const picked = (box: DrawnBox): void => {
    const read = scene()
    const node = box.key
    const name = named(node)
    if (read === null || read.revision === null || read.design === null)
      return holding({status: 'failed', node, name, reason: NO_REVISION})
    const {design: ref, revision, route} = read
    holding({status: 'loading', node, name})
    void readNodePicture({ctx, design: ref, revision, node, route}).then((answered) => {
      if (ctx.signal.aborted || held.picture.node !== node) return
      holding(pictureHeld({answered, node, name}))
    })
  }

  const said = (): string => {
    if (!shown.on) return OFF
    if (held.scene.status === 'failed') return sayUnreadable(held.scene.reason)
    if (held.scene.status !== 'ready') return READING
    const read = held.scene.scene
    if (read.revision === null) return read.unread[0]?.reason ?? sayUnpaired(read.route)
    if (drawn().boxes.length === NOTHING) return sayElsewhere(read.route)
    return saidAbout(drawn())
  }

  createKeyed(
    () => (shown.on ? {route: onThisRoute(), wrote: landed()?.at ?? null} : undefined),
    (asked) => {
      holding({status: 'idle', node: null})
      void readBoxesScene({ctx, route: asked.route, wrote: (read) => write(read)})
    },
    {equals: (previous, next) => previous.route === next.route && previous.wrote === next.wrote},
  )

  createKeyed(
    () => (held.scene.status === 'ready' ? {revision: held.scene.scene.revision} : undefined),
    () => {
      const moved = drawn().handedDown
      if (moved.length === NOTHING) return
      ctx.log.info({
        message: 'the design boxes moved the padding a dropped wrapper states onto the node it wrapped',
        action: BOXES_PANEL,
        moved: moved.length,
        examples: moved.slice(NOTHING, SAID_EXAMPLES).map((one) => ({
          from: one.from,
          to: one.to,
          padding: one.padding,
        })),
      })
    },
    {equals: (previous, next) => previous.revision === next.revision},
  )

  createKeyed(
    () => shown.on || undefined,
    () => {
      const layer = ctx.overlay()
      const dispose = render(
        () => <DesignBoxes boxes={() => drawn().boxes} inspecting={inspecting} named={named} picked={picked} />,
        layer.element,
      )
      followLivePage({root: document.body, wrote: (reading) => write({rects: reading.rects})})
      onCleanup(() => {
        dispose()
        layer.dispose()
      })
    },
  )

  const tab: PanelTab = {
    id: BOXES_PANEL,
    title: 'Design',
    pinned: true,
    label: () => (
      <>
        <ctx.ui.Icon name="scan-search" />
        Design
      </>
    ),
  }

  ctx.add(Panel, {
    id: BOXES_PANEL,
    region: 'pane',
    list: () => [tab],
    render: () => (
      <div class={PANEL_STYLE}>
        <ctx.ui.Switch
          label="Design boxes"
          checked={shown.on}
          onChange={(on) =>
            showing((draft) => {
              draft.on = on
            })
          }
        />
        <ctx.ui.SegmentGroup
          label="What a pointer does over the boxes"
          items={[...POINTER_STATES]}
          value={held.pointer}
          disabled={!shown.on}
          onChange={(value) => {
            if (value !== WATCHING && value !== INSPECTING) return
            if (value === WATCHING) holding({status: 'idle', node: null})
            write({pointer: value})
          }}
        />
        <p class={SAID_STYLE}>{inspecting() ? INSPECTING_SAID : WATCHING_SAID}</p>
        <p class={SAID_STYLE}>{said()}</p>
        <Show when={inspecting()}>
          <PictureShown ctx={ctx} held={held.picture} />
        </Show>
      </div>
    ),
  })
}
