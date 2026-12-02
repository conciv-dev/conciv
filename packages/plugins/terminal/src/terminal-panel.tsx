import {createMemo, ErrorBoundary, lazy, Show, Suspense, type ComponentProps, type JSX} from 'solid-js'
import {useQueryClient} from '@conciv/client'
import {usePlugin, type MountedSession} from '@conciv/frontend-plugin-api'
import {EvlogError} from 'evlog'
import {causeFrom, terminalErrors} from './errors/errors.js'
import type {TerminalState} from './terminal-state.js'
import {TerminalToolbar} from './terminal-toolbar.js'

type SurfaceModule = typeof import('./terminal-surface.js')

const SURFACE_QUERY_KEY = ['conciv.terminal', 'surface-module']

function TerminalSurface(props: ComponentProps<SurfaceModule['default']>): JSX.Element {
  const queryClient = useQueryClient()
  const loaded = queryClient.getQueryData<SurfaceModule>(SURFACE_QUERY_KEY)
  const Surface =
    loaded?.default ??
    lazy(() =>
      queryClient.fetchQuery({
        queryKey: SURFACE_QUERY_KEY,
        queryFn: () => import('./terminal-surface.js'),
        staleTime: Infinity,
        gcTime: Infinity,
      }),
    )
  return <Surface {...props} />
}

function FailureNotice(props: {error: EvlogError; onRetry: () => void}): JSX.Element {
  const ctx = usePlugin()
  return (
    <div class="p-2.5">
      <div
        class="text-chat-xs text-chat-text px-3 py-2.5 border border-chat-danger-line rounded-chat-surface-md bg-chat-fill flex gap-2 items-center justify-between"
        role="alert"
      >
        <span class="flex flex-col gap-1">
          <span>{props.error.message}</span>
          <Show when={props.error.fix}>{(fix) => <span class="text-chat-dim">{fix()}</span>}</Show>
        </span>
        <ctx.ui.Button variant="contrast" size="small" onClick={() => props.onRetry()}>
          Retry
        </ctx.ui.Button>
      </div>
    </div>
  )
}

export function TerminalPanel(props: {session: MountedSession; terminal: TerminalState}): JSX.Element {
  const ctx = usePlugin()
  const key = createMemo(() => props.terminal.key(props.session.id))
  const failure = createMemo(() => props.terminal.failure(props.session.id))
  let host: HTMLDivElement | undefined
  const themeHost = () => host ?? document.body
  return (
    <div
      ref={(element) => {
        host = element
      }}
      class="flex flex-1 flex-col min-h-0"
    >
      <TerminalToolbar session={props.session} terminal={props.terminal} />
      <Show
        when={failure()}
        fallback={
          <Show when={props.terminal.ready(props.session.id)}>
            <Show keyed when={key()}>
              {(current) => (
                <ErrorBoundary
                  fallback={(cause: unknown, reset) => {
                    ctx.log.error({
                      action: 'terminal',
                      message: 'loading the session terminal failed',
                      sessionId: props.session.id,
                      error: cause,
                    })
                    return (
                      <FailureNotice
                        error={EvlogError.isEvlogError(cause) ? cause : terminalErrors.OPEN_FAILED(causeFrom(cause))}
                        onRetry={reset}
                      />
                    )
                  }}
                >
                  <Suspense>
                    <TerminalSurface
                      session={props.session}
                      terminal={props.terminal}
                      terminalKey={current}
                      themeHost={themeHost}
                    />
                  </Suspense>
                </ErrorBoundary>
              )}
            </Show>
          </Show>
        }
      >
        {(error) => <FailureNotice error={error()} onRetry={() => props.terminal.retry()} />}
      </Show>
    </div>
  )
}
