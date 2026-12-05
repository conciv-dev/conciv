import {ErrorBoundary, For, Show, Suspense, type JSX} from 'solid-js'
import type {IconName} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import type {DetailsDeps} from './details-deps.js'
import type {InsightsData} from './insights-data.js'
import {rangeLabel} from './format.js'
import type {Range} from './rpc.js'

export type SectionProps = DetailsDeps & {readonly data: InsightsData}

const LIST = new Intl.ListFormat(undefined, {type: 'conjunction'})

type LoadedProps = {
  readonly ui: InternalUi
  readonly what: string
  readonly busy?: boolean
  readonly children: JSX.Element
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
      <Suspense fallback={<props.ui.Loading title={`Loading ${props.what}`} />}>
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

type NoRowsProps = {
  readonly ui: InternalUi
  readonly what: string
  readonly icon: IconName
  readonly range: Range | undefined
  readonly fills: string
  readonly filters: readonly string[]
  readonly onClear: () => void
}

export function NoRows(props: NoRowsProps): JSX.Element {
  const unfiltered = () => {
    const range = props.range
    return range === undefined ? `No ${props.what} yet` : `No ${props.what} in the ${rangeLabel(range)}`
  }
  return (
    <Show
      when={props.filters.length > 0}
      fallback={
        <props.ui.Empty icon={<props.ui.Icon name={props.icon} />} title={unfiltered()} description={props.fills} />
      }
    >
      <props.ui.Empty
        icon={<props.ui.Icon name="search" />}
        title={`No ${props.what} match these filters`}
        description={`Filtered by ${LIST.format(props.filters)}.`}
      >
        <props.ui.Button size="small" variant="neutral" onClick={() => props.onClear()}>
          Clear filters
        </props.ui.Button>
      </props.ui.Empty>
    </Show>
  )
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

export function ListArea(props: {children: JSX.Element}): JSX.Element {
  return (
    <div class="flex flex-1 flex-col min-h-0 relative overflow-hidden isolate [&>[data-part=backdrop]]:pointer-events-none">
      {props.children}
    </div>
  )
}
