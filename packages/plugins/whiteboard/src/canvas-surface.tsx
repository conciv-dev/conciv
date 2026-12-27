import {onMount, Show, type JSX} from 'solid-js'
import {Portal} from 'solid-js/web'
import {makeEventListener} from '@solid-primitives/event-listener'
import excalidrawCss from '@excalidraw/excalidraw/index.css?inline'
import {usePlugin} from '@conciv/frontend-plugin-api'
import {Island} from './island.js'
import {LiveCursorsProvider} from './live-cursors.js'
import {WhiteboardDbProvider} from './db.js'
import {CommentsProvider} from './comments.js'
import {PinsLayer} from './pins.js'
import {Inbox, InboxToggle} from './inbox.js'
import {ThreadPopover} from './thread.js'
import {useCanvas} from './canvas.js'

const CANVAS_STYLES = excalidrawCss
  .replaceAll(/:root\[dir=(ltr|rtl)\]/g, ':host(:dir($1))')
  .replaceAll(/:root(?=\s*\{)/g, ':host')

const INBOX_CORNER = 'fixed inset-3 flex flex-col items-end pointer-events-none'

const EXCALIDRAW_INSIDE_MARKER = 'data-prevent-outside-click'

const OPEN_CHAT_LAYER =
  '[data-scope]:not([data-scope="tabs"], [data-scope="dialog"], [data-scope="collapsible"])[data-part="content"][data-state="open"]'

const layerOpenBeside = (node: unknown): boolean => {
  if (!(node instanceof Node)) return false
  const root = node.getRootNode()
  return (root instanceof ShadowRoot || root instanceof Document) && root.querySelector(OPEN_CHAT_LAYER) !== null
}

const escapeLeftToOthers = (event: KeyboardEvent, layers: readonly HTMLElement[], dialogOpen: boolean): boolean => {
  const path = event.composedPath()
  return (
    event.key !== 'Escape' || dialogOpen || layers.some((layer) => path.includes(layer)) || layerOpenBeside(path[0])
  )
}

function CanvasView(props: {canvas: HTMLElement}): JSX.Element {
  const view = useCanvas()
  return (
    <>
      <LiveCursorsProvider>
        <Island mount={props.canvas} />
      </LiveCursorsProvider>
      <Portal mount={view.layer}>
        <Show when={view.visible()}>
          <PinsLayer />
          <div class={INBOX_CORNER}>
            <InboxToggle />
            <Inbox />
          </div>
        </Show>
        <ThreadPopover />
      </Portal>
    </>
  )
}

export default function CanvasSurface(): JSX.Element {
  const ctx = usePlugin()
  const view = useCanvas()
  const canvas = ctx.overlay({styles: [CANVAS_STYLES]})
  const overlayRoot = canvas.element.getRootNode()
  if (overlayRoot instanceof ShadowRoot) overlayRoot.host.setAttribute(EXCALIDRAW_INSIDE_MARKER, '')
  onMount(() =>
    makeEventListener(
      window,
      'keydown',
      (event) => {
        if (!view.visible() || escapeLeftToOthers(event, [canvas.element, view.layer], ctx.dialogs.active())) return
        event.preventDefault()
        event.stopPropagation()
        view.close()
      },
      true,
    ),
  )
  return (
    <WhiteboardDbProvider>
      <CommentsProvider>
        <CanvasView canvas={canvas.element} />
      </CommentsProvider>
    </WhiteboardDbProvider>
  )
}
