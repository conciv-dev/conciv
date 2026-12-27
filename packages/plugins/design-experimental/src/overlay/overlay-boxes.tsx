import {createMemo, For, onCleanup, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {render} from 'solid-js/web'
import {createKeyed, Panel, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import {followLivePage, type LiveRects} from './live-page.js'
import {overlayBoxes, saidAbout, type DrawnBox} from './overlay-boxes-machine.js'
import {readBoxesScene, type SceneHeld} from './overlay-boxes-scene.js'
import {type Box, type Scene} from './overlay-rpc.js'

const BOXES_PANEL = 'design-boxes'

const BOXES_SHOWN = 'boxes-shown'

const NO_NODES: Scene['nodes'] = []

const NOTHING = 0

const SAID_EXAMPLES = 5

const BOX_STYLE = 'pointer-events-none absolute border border-primary'

const PANEL_STYLE = 'flex flex-col gap-2 p-3'

const SAID_STYLE = 'text-xs color-muted'

const READING = 'reading what the pairing knows about this route'

const OFF = 'the boxes are off for this session'

const sayUnpaired = (route: string): string =>
  `${route} has not been paired against a design yet, so nothing is drawn; call design_get on this route to pair it`

const sayElsewhere = (route: string): string =>
  `the pairing on ${route} names no element this page builds, so it is a pairing of another region and nothing is drawn`

const sayUnreadable = (reason: string): string => `nothing is drawn because the pairing could not be read: ${reason}`

type BoxesHeld = {
  readonly scene: SceneHeld
  readonly rects: LiveRects
}

const boxStyle = (box: Box) => ({
  left: `${String(Math.round(box.x))}px`,
  top: `${String(Math.round(box.y))}px`,
  width: `${String(Math.round(box.w))}px`,
  height: `${String(Math.round(box.h))}px`,
})

function DesignBoxes(props: {readonly boxes: () => readonly DrawnBox[]}): JSX.Element {
  return (
    <For each={props.boxes()}>
      {(drawn) => <div class={BOX_STYLE} style={boxStyle(drawn.box)} aria-hidden="true" />}
    </For>
  )
}

export const installDesignBoxes = (ctx: Context): void => {
  const [shown, showing] = ctx.storage.memory(BOXES_SHOWN, {initial: {on: true}})
  const [held, write] = createStore<BoxesHeld>({scene: {status: 'idle'}, rects: new Map<string, Box>()})

  const scene = (): Scene | null => (held.scene.status === 'ready' ? held.scene.scene : null)

  const drawn = createMemo(() => overlayBoxes({nodes: scene()?.nodes ?? NO_NODES, rects: held.rects}))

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
    () => (shown.on ? {route: location.pathname} : undefined),
    (asked) => void readBoxesScene({ctx, route: asked.route, wrote: (read) => write(read)}),
    {equals: (previous, next) => previous.route === next.route},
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
      const dispose = render(() => <DesignBoxes boxes={() => drawn().boxes} />, layer.element)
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
        <p class={SAID_STYLE}>{said()}</p>
      </div>
    ),
  })
}
