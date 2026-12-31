import {render} from 'solid-js/web'
import {createStore} from 'solid-js/store'
import {openInItems} from './overlay-open-in.js'
import {createEscapes} from '../../page/escapes.js'
import {followLivePage, type LiveRects} from './live-page.js'
import {readBoxesScene, type SceneHeld} from './overlay-boxes-scene.js'
import {revisedByRoute, revisionOnThisRoute} from './overlay-revised.js'
import {type Box, type FomNodeView, type Scene} from '../overlay-rpc.js'
import {type NodePlaces, overlayPlaces} from '../overlay-place-machine.js'
import {type DrawnBox, overlayBoxes, saidAbout} from '../overlay-boxes-machine.js'
import {Switch as Choose, createMemo, For, type JSX, Match, onCleanup, Show} from 'solid-js'
import {type Context, createKeyed, type IconName, Panel, type PanelTab, Slot} from '@conciv/frontend-plugin-api'
import {
  pictureHeld,
  type PictureHeld,
  type PictureTaken,
  readNodePicture,
  releasePicture,
} from './overlay-picture-held.js'

const BOXES_PANEL = 'design-boxes'

const BOXES_SHOWN = 'boxes-shown'

const NO_NODES: Scene['nodes'] = []

const NOTHING = 0

const SAID_EXAMPLES = 5

const BOX_STYLE =
  'pointer-events-auto absolute border border-primary cursor-pointer bg-transparent p-0 hover:bg-primary-soft hover:border-primary-hover focus-visible:bg-primary-soft outline-focus'

const PANEL_STYLE = 'flex flex-col gap-2 p-3'

const SAID_STYLE = 'text-xs color-muted'

const SHOWN_STYLE = 'flex flex-col gap-2 w-[320px] max-w-[80vw] min-h-0'

const FRAME_STYLE = 'flex min-h-0 justify-center pad-optical-2 rounded-md border border-base bg-sunken'

const PICTURE_STYLE = 'min-h-0 max-w-full object-contain'

const NODE_STYLE = 'text-cap-box text-xs color-base font-mono break-all'

const HEAD_STYLE = 'flex shrink-0 items-center justify-between gap-2 icon-lg'

const OPEN_IN = 'Open in'

const FACTS_STYLE = 'flex shrink-0 flex-wrap gap-1'

const READING = 'reading what the pairing knows about this route'

const OFF = 'the boxes are off for this session'

const BOXES_SAID = 'click a box to see the design node it stands for; turn the boxes off to use the page underneath'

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
  readonly picture: PictureHeld
  readonly at: HTMLElement | null
}

const boxStyle = (box: Box) => ({
  left: `${String(Math.round(box.x))}px`,
  top: `${String(Math.round(box.y))}px`,
  width: `${String(Math.round(box.w))}px`,
  height: `${String(Math.round(box.h))}px`,
})

const sameOrder = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((id, at) => id === other[at])

function DesignBox(props: {
  readonly drawn: () => DrawnBox | undefined
  readonly named: (key: string) => string | null
  readonly picked: (drawn: DrawnBox, at: HTMLElement) => void
}): JSX.Element {
  return (
    <Show when={props.drawn()}>
      {(drawn) => (
        <button
          type="button"
          class={BOX_STYLE}
          style={boxStyle(drawn().box)}
          aria-label={sayBox({name: props.named(drawn().key), key: drawn().key})}
          onClick={(event) => props.picked(drawn(), event.currentTarget)}
        />
      )}
    </Show>
  )
}

function DesignBoxes(props: {
  readonly boxes: () => readonly DrawnBox[]
  readonly named: (key: string) => string | null
  readonly picked: (drawn: DrawnBox, at: HTMLElement) => void
}): JSX.Element {
  const byId = createMemo(() => new Map(props.boxes().map((drawn) => [drawn.id, drawn])))
  const ids = createMemo(() => props.boxes().map((drawn) => drawn.id), undefined, {equals: sameOrder})
  return (
    <For each={ids()}>
      {(id) => <DesignBox drawn={() => byId().get(id)} named={props.named} picked={props.picked} />}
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

function OpenIn(props: {
  readonly ctx: Context
  readonly figmaIcon: IconName
  readonly places: NodePlaces
  readonly route: string
}): JSX.Element {
  return (
    <props.ctx.ui.Menu
      label={OPEN_IN}
      trigger="button"
      variant="contrast"
      chevron
      placement="bottom-start"
      items={[...openInItems({ctx: props.ctx, figmaIcon: props.figmaIcon, places: props.places, route: props.route})]}
    />
  )
}

function PictureShown(props: {
  readonly ctx: Context
  readonly figmaIcon: IconName
  readonly held: PictureHeld
  readonly places: () => NodePlaces | null
  readonly route: string
}): JSX.Element {
  const openIn = (): NodePlaces | null => props.places()
  return (
    <div class={SHOWN_STYLE}>
      <Choose>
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
              <p class={SAID_STYLE}>{none().read.reason}</p>
            </props.ctx.ui.Callout>
          )}
        </Match>
        <Match when={props.held.status === 'shown' ? props.held : null}>
          {(shown) => (
            <>
              <div class={HEAD_STYLE}>
                <p class={NODE_STYLE}>{sayBox({name: shown().name, key: shown().node})}</p>
                <Show when={openIn()}>
                  {(places) => (
                    <OpenIn ctx={props.ctx} figmaIcon={props.figmaIcon} places={places()} route={props.route} />
                  )}
                </Show>
              </div>
              <div class={FRAME_STYLE}>
                <img
                  class={PICTURE_STYLE}
                  src={shown().url}
                  width={shown().read.width}
                  height={shown().read.height}
                  alt={`the design of ${sayBox({name: shown().name, key: shown().read.node})}`}
                />
              </div>
              <PictureFacts ctx={props.ctx} read={shown().read} />
            </>
          )}
        </Match>
      </Choose>
    </div>
  )
}

export const installDesignBoxes = (ctx: Context, figmaIcon: IconName): void => {
  const escapes = createEscapes({log: ctx.log, action: BOXES_PANEL})
  const [shown, showing] = ctx.storage.memory(BOXES_SHOWN, {initial: {on: true}})
  const [held, write] = createStore<BoxesHeld>({
    scene: {status: 'idle'},
    rects: new Map<string, Box>(),
    picture: {status: 'idle', node: null},
    at: null,
  })

  const onThisRoute = (): string => location.pathname

  const landed = revisionOnThisRoute({revised: revisedByRoute(ctx), route: onThisRoute})

  const scene = (): Scene | null => (held.scene.status === 'ready' ? held.scene.scene : null)

  const drawn = createMemo(() => overlayBoxes({nodes: scene()?.nodes ?? NO_NODES, rects: held.rects}))

  const design = createMemo(() => {
    const nodes = new Map<string, FomNodeView>()
    for (const node of scene()?.nodes ?? NO_NODES) if (node.layer === 'fom') nodes.set(node.key, node)
    return nodes
  })

  const named = (key: string): string | null => design().get(key)?.name ?? null

  const placesShown = (): NodePlaces | null => {
    const node = held.picture.node
    const read = scene()
    if (node === null || read === null) return null
    return overlayPlaces({node, design: read.design, nodes: read.nodes})
  }

  const stillDrawn = (): boolean => {
    const node = held.picture.node
    return node !== null && drawn().boxes.some((box) => box.key === node)
  }

  const closed = (): void => {
    releasePicture(held.picture)
    write({picture: {status: 'idle', node: null}, at: null})
  }

  const holding = (next: PictureHeld, at: HTMLElement): void => {
    releasePicture(held.picture)
    write({picture: next, at})
  }

  onCleanup(() => releasePicture(held.picture))

  const picked = (box: DrawnBox, at: HTMLElement): void => {
    const read = scene()
    const node = box.key
    const name = named(node)
    if (read === null || read.revision === null || read.design === null)
      return holding({status: 'failed', node, name, reason: NO_REVISION}, at)
    const {design: ref, revision, route} = read
    holding({status: 'loading', node, name}, at)
    escapes.dropped(() =>
      readNodePicture({ctx, design: ref, revision, node, frames: box.frames, route}).then((answered) => {
        if (ctx.signal.aborted || held.picture.node !== node) return
        holding(pictureHeld({answered, node, name}), at)
      }),
    )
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
      closed()
      escapes.dropped(() => readBoxesScene({ctx, route: asked.route, wrote: (read) => write(read)}))
    },
    {equals: (previous, next) => previous.route === next.route && previous.wrote === next.wrote, otherwise: closed},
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
        () => <DesignBoxes boxes={() => drawn().boxes} named={named} picked={picked} />,
        layer.element,
      )
      followLivePage({root: document.body, wrote: (reading) => write({rects: reading.rects}), escapes})
      onCleanup(() => {
        dispose()
        layer.dispose()
      })
    },
  )

  ctx.add(Slot, {
    at: 'page.overlay',
    hides: false,
    render: () => (
      <Show when={held.at !== null && held.picture.status !== 'idle' && stillDrawn()}>
        <ctx.ui.Popover
          anchor={() => held.at ?? undefined}
          open={held.picture.status !== 'idle'}
          onOpenChange={(open) => {
            if (!open) closed()
          }}
          label="The design behind this box"
        >
          <PictureShown
            ctx={ctx}
            figmaIcon={figmaIcon}
            held={held.picture}
            places={placesShown}
            route={onThisRoute()}
          />
        </ctx.ui.Popover>
      </Show>
    ),
  })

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
        <Show when={shown.on}>
          <p class={SAID_STYLE}>{BOXES_SAID}</p>
        </Show>
        <p class={SAID_STYLE}>{said()}</p>
      </div>
    ),
  })
}
