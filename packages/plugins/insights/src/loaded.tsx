import {ErrorBoundary, For, Show, Suspense, type JSX} from 'solid-js'
import type {QueryUtils} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import type {InsightsData} from './insights-data.js'

export type SectionProps = {
  readonly ui: InternalUi
  readonly utils: () => QueryUtils
  readonly data: InsightsData
}

type LoadedProps = {
  readonly ui: InternalUi
  readonly what: string
  readonly busy?: boolean
  readonly children: JSX.Element
}

function Loading(props: {ui: InternalUi; what: string}): JSX.Element {
  return (
    <div role="status" class="text-chat-sm text-chat-text-3 py-6 flex gap-2 items-center justify-center">
      <props.ui.Loader size="small" />
      {`Loading ${props.what}`}
    </div>
  )
}

function readMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function Loaded(props: LoadedProps): JSX.Element {
  return (
    <ErrorBoundary
      fallback={(error, reset) => (
        <div class="py-2 flex flex-col gap-2 items-start">
          <props.ui.ErrorMessage label={`The ${props.what} could not load`} message={readMessage(error)} />
          <props.ui.Button size="small" variant="neutral" icon="rotate-cw" onClick={() => reset()}>
            Try again
          </props.ui.Button>
        </div>
      )}
    >
      <Suspense fallback={<Loading ui={props.ui} what={props.what} />}>
        <div
          aria-busy={props.busy === true ? 'true' : undefined}
          class="flex flex-1 flex-col gap-3 min-h-0 min-w-0 aria-busy:opacity-60"
        >
          {props.children}
        </div>
      </Suspense>
    </ErrorBoundary>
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
