import {z} from 'zod'
import {render} from 'solid-js/web'
import {createStore} from 'solid-js/store'
import pluginCss from './.generated/css.js'
import {whiteboardStores} from './stores.js'
import {useQuery} from '@conciv/client/solid'
import {whiteboardToolCards} from './cards.js'
import {OpaqueUi} from '@internal/frontend-app-api'
import {ComposePopover} from './compose-popover.js'
import {Page} from '@conciv/frontend-plugin-api/page'
import {WhiteboardCanvasMachine} from './canvas-machine.js'
import {getOwner, type JSX, onCleanup, Show} from 'solid-js'
import {WhiteboardCanvas, WhiteboardNotices} from './overlay.js'
import {CommentComposeProvider, createCommentCompose} from './comment-compose.js'
import {
  ComposerPill,
  Plugin,
  SettingsPage,
  Slot,
  Style,
  ToolRegistry,
  usePlugin,
  useQuery,
} from '@conciv/frontend-plugin-api'

const COMMENT_BIND_DEADLINE_MS = 5_000
const ComposeOptions = z.object({
  commentBindDeadlineMs: z.number().positive().default(COMMENT_BIND_DEADLINE_MS).catch(COMMENT_BIND_DEADLINE_MS),
})

const CANVAS_BACKGROUND_ROW = 'settings-whiteboard-canvas-background'
const LABEL = 'Canvas background: see the page through the canvas'

function CanvasBackgroundRow(): JSX.Element {
  const ctx = usePlugin<{stores: typeof whiteboardStores}>()
  const ui = ctx.ui
  const canvas = ctx.stores.canvas
  return (
    <ui.SettingsRow
      id={CANVAS_BACKGROUND_ROW}
      title={LABEL}
      description="Off, the whiteboard draws on a solid background that follows the theme."
    >
      <ui.Switch
        label={LABEL}
        hideLabel
        checked={canvas.value.transparent}
        onChange={(checked) =>
          canvas.update((draft) => {
            draft.transparent = checked
          })
        }
      />
    </ui.SettingsRow>
  )
}

const whiteboard: Plugin.Definition<typeof whiteboardStores> = Plugin.define({
  stores: whiteboardStores,
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const [canvas, setCanvas] = createStore<WhiteboardCanvasMachine.CanvasState>({
      ...WhiteboardCanvasMachine.initialCanvas,
    })
    const compose = createCommentCompose({
      bindDeadlineMs: ComposeOptions.parse(ctx.options).commentBindDeadlineMs,
      log: ctx.log,
    })
    const visible = (): boolean => canvas.open && compose.view().idle
    const page = ctx.use(Page)
    const surface = useQuery(() =>
      ctx.query('canvas-surface', {
        queryFn: () => import('./canvas-surface.js').then((module) => module.default),
        enabled: canvas.engaged,
        retry: false,
        refetchOnWindowFocus: false,
      }),
    )
    const dispatchCanvas = (event: Parameters<typeof WhiteboardCanvasMachine.transitionCanvas>[1]): void => {
      const next = WhiteboardCanvasMachine.transitionCanvas(canvas, event)
      setCanvas(next.state)
      next.effects.forEach(() => void surface.refetch())
    }
    const close = (): void => dispatchCanvas({type: 'closed'})
    const layer = document.createElement('div')
    const overlay: Slot = {
      at: 'page.overlay',
      get hides() {
        return visible() && compose.view().hidesChat
      },
      render: () => (
        <Show when={visible()}>
          <WhiteboardNotices surface={surface} layer={layer} />
        </Show>
      ),
    }
    const pill: ComposerPill = {
      id: 'whiteboard-open',
      order: 20,
      show: () => ({
        label: 'Whiteboard',
        icon: 'presentation',
        title: 'Open the whiteboard canvas',
        run: () => dispatchCanvas({type: 'toggled', surfaceFailed: surface.isError}),
      }),
    }
    const commentPill: ComposerPill = {
      id: 'whiteboard-comment',
      order: 19,
      show: () => {
        const live = page()
        if (live.status !== 'active' || !compose.view().canComment) return undefined
        return {
          label: 'Comment',
          icon: 'message-square-plus',
          title: 'Comment on an element',
          run: () =>
            compose.start({
              pick: () => live.value.pick(),
              canvasOpen: () => canvas.open,
              added: () => void ctx.toast.show({title: 'Comment added to the whiteboard', variant: 'success'}),
              unbound: () =>
                void ctx.toast.show({
                  title: 'The comment was not added: open the whiteboard and try again',
                  variant: 'error',
                }),
            }),
        }
      },
    }
    onCleanup(
      render(
        () => (
          <CommentComposeProvider compose={compose}>
            <WhiteboardCanvas surface={surface} visible={visible} layer={layer} close={close} />
          </CommentComposeProvider>
        ),
        document.createDocumentFragment(),
        undefined,
        {owner: getOwner()},
      ),
    )
    ctx.add(ComposerPill, pill)
    ctx.add(SettingsPage, {
      id: 'canvas-background',
      page: 'general',
      section: 'general',
      title: 'Whiteboard canvas background',
      entries: [
        {
          id: CANVAS_BACKGROUND_ROW,
          title: 'Canvas background',
          keywords: 'whiteboard canvas background transparent solid',
        },
      ],
      render: () => <CanvasBackgroundRow />,
    })
    ctx.add(ComposerPill, commentPill)
    whiteboardToolCards(OpaqueUi.toInternal(ctx.ui)).forEach((card) => ctx.add(ToolRegistry, card))
    ctx.add(Slot, overlay)
    ctx.add(Slot, {
      at: 'page.overlay',
      get hides() {
        return compose.view().anchor !== undefined
      },
      render: () => (
        <Show when={compose.view().anchor} keyed>
          {(anchor) => (
            <CommentComposeProvider compose={compose}>
              <ComposePopover anchor={anchor} />
            </CommentComposeProvider>
          )}
        </Show>
      ),
    })
  },
})

export default whiteboard
