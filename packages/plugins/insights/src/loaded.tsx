import {Match, Show, Switch, type JSX} from 'solid-js'
import type {QueryUtils} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'

export type SectionProps = {
  readonly ui: InternalUi
  readonly utils: () => QueryUtils
}

type LoadedProps<T> = {
  readonly ui: InternalUi
  readonly what: string
  readonly data: T | undefined
  readonly error: Error | null
  readonly onRetry: () => void
  readonly children: (data: () => T) => JSX.Element
}

export function Loaded<T>(props: LoadedProps<T>): JSX.Element {
  return (
    <Switch
      fallback={
        <div role="status" class="text-chat-sm text-chat-text-3 py-6 flex gap-2 items-center justify-center">
          <props.ui.Loader size="small" />
          {`Loading ${props.what}`}
        </div>
      }
    >
      <Match when={props.data}>{(data) => props.children(data)}</Match>
      <Match when={props.error}>
        {(error) => (
          <div class="py-2 flex flex-col gap-2 items-start">
            <props.ui.ErrorMessage label={`The ${props.what} could not load`} message={error().message} />
            <props.ui.Button size="small" variant="neutral" icon="rotate-cw" onClick={() => props.onRetry()}>
              Try again
            </props.ui.Button>
          </div>
        )}
      </Match>
    </Switch>
  )
}

export function Empty(props: {children: string}): JSX.Element {
  return <p class="text-chat-sm text-chat-text-3 py-6 text-center">{props.children}</p>
}

export function LoadMore(props: {ui: InternalUi; more: boolean; busy: boolean; onLoad: () => void}): JSX.Element {
  return (
    <Show when={props.more}>
      <div class="py-2 flex justify-center">
        <props.ui.Button size="small" variant="neutral" busy={props.busy} onClick={() => props.onLoad()}>
          Load more
        </props.ui.Button>
      </div>
    </Show>
  )
}

export const LIST = 'flex flex-col min-w-0'
export const ROW = 'py-2 border-b border-chat-line-soft flex flex-col gap-1 min-w-0'
export const META = 'text-chat-xs text-chat-text-3 flex flex-wrap gap-x-2 gap-y-0.5 items-center min-w-0'
export const FILTERS = 'flex flex-wrap gap-2 items-end'
