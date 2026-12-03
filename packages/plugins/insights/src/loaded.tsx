import {For, Match, Show, Suspense, Switch, type JSX} from 'solid-js'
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
  readonly busy?: boolean
  readonly children: (data: () => T) => JSX.Element
}

function Loading(props: {ui: InternalUi; what: string}): JSX.Element {
  return (
    <div role="status" class="text-chat-sm text-chat-text-3 py-6 flex gap-2 items-center justify-center">
      <props.ui.Loader size="small" />
      {`Loading ${props.what}`}
    </div>
  )
}

export function Loaded<T>(props: LoadedProps<T>): JSX.Element {
  return (
    <Suspense fallback={<Loading ui={props.ui} what={props.what} />}>
      <Switch fallback={<Loading ui={props.ui} what={props.what} />}>
        <Match when={props.data}>
          {(data) => (
            <div
              aria-busy={props.busy === true ? 'true' : undefined}
              class="flex flex-1 flex-col gap-3 min-h-0 min-w-0 aria-busy:opacity-60"
            >
              {props.children(data)}
            </div>
          )}
        </Match>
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
    </Suspense>
  )
}

export function Empty(props: {children: string}): JSX.Element {
  return <p class="text-chat-sm text-chat-text-3 m-0 py-6 text-center">{props.children}</p>
}

export function Parts(props: {values: readonly string[]}): JSX.Element {
  return (
    <span class="flex flex-wrap gap-x-1.5 min-w-0">
      <For each={props.values.filter((value) => value !== '')}>
        {(value, index) => (
          <>
            <Show when={index() > 0}>
              <span aria-hidden="true">·</span>
            </Show>
            <span class="tabular-nums">{value}</span>
          </>
        )}
      </For>
    </span>
  )
}

export const SECTION = 'flex flex-1 flex-col gap-3 min-h-0'
export const FILTERS = 'flex flex-wrap gap-2 items-center shrink-0'
