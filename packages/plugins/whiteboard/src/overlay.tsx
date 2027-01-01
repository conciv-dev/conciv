import {Dynamic} from 'solid-js/web'
import {CanvasProvider} from './canvas.js'
import {WhiteboardRoomProvider} from './room.js'
import type {UseQueryResult} from '@conciv/frontend-plugin-api'
import {type Context, usePlugin} from '@conciv/frontend-plugin-api'
import {type Accessor, ErrorBoundary, type JSX, Match, onCleanup, onMount, Show, Switch} from 'solid-js'

type CanvasSurface = UseQueryResult<(typeof import('./canvas-surface.js'))['default']>

function reportFailure(ctx: Context, error: unknown): void {
  ctx.log.error({message: 'the whiteboard canvas failed to open', action: 'whiteboard', surface: 'canvas', error})
  ctx.toast.show({title: 'The whiteboard needs a running conciv server', variant: 'error'})
}

function CanvasFailed(props: {error: unknown}): JSX.Element {
  const ctx = usePlugin()
  onMount(() => reportFailure(ctx, props.error))
  return undefined
}

function Notice(props: {title: string; variant?: 'default' | 'loading'}): JSX.Element {
  const toast = usePlugin().toast
  onMount(() => {
    const shown = toast.show({title: props.title, variant: props.variant, persistent: true})
    onCleanup(() => shown.dismiss())
  })
  return undefined
}

function readRoom(ctx: Context): string | undefined {
  const session = ctx.sessions.current()
  return session && !session.pending ? session.id : undefined
}

export function WhiteboardNotices(props: {surface: CanvasSurface; layer: HTMLElement}): JSX.Element {
  const ctx = usePlugin()
  return (
    <div class="color-base font-sans pointer-events-none inset-0 fixed z-under">
      <Switch>
        <Match when={props.surface.isLoading}>
          <Notice title="Loading the whiteboard…" variant="loading" />
        </Match>
        <Match when={props.surface.error} keyed>
          {(error) => <CanvasFailed error={error} />}
        </Match>
        <Match when={readRoom(ctx) === undefined}>
          <Notice title="Start a chat session to open the whiteboard." />
        </Match>
      </Switch>
      {props.layer}
    </div>
  )
}

export function WhiteboardCanvas(props: {
  surface: CanvasSurface
  visible: Accessor<boolean>
  layer: HTMLElement
  close: () => void
}): JSX.Element {
  const ctx = usePlugin()
  return (
    <ErrorBoundary fallback={(error) => <CanvasFailed error={error} />}>
      <Show when={props.surface.isSuccess && props.surface.data}>
        {(loaded) => (
          <Show when={readRoom(ctx)} keyed>
            {(current) => (
              <WhiteboardRoomProvider room={current}>
                <CanvasProvider visible={props.visible} close={props.close} layer={props.layer}>
                  <Dynamic component={loaded()} />
                </CanvasProvider>
              </WhiteboardRoomProvider>
            )}
          </Show>
        )}
      </Show>
    </ErrorBoundary>
  )
}
