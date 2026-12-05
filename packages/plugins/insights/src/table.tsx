import {createMemo, createUniqueId, For, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Key} from '@solid-primitives/keyed'
import type {InternalUi} from '@internal/frontend-app-api'

export type Column<Row> = {
  readonly id: string
  readonly header: string
  readonly cell: (row: Row) => JSX.Element
  readonly width?: number
  readonly shownFrom?: 'md' | 'xl' | '2xl' | '3xl'
}

type TableProps<Row> = {
  readonly ui: InternalUi
  readonly label: string
  readonly rows: readonly Row[]
  readonly readKey: (row: Row) => string
  readonly columns: readonly Column<Row>[]
  readonly onRowClick?: (row: Row) => void
  readonly readCurrent?: (row: Row) => boolean
  readonly rowHint?: string
  readonly busy?: boolean
  readonly more?: boolean
  readonly onMore?: () => void
  readonly loadingMore?: boolean
}

type Size = NonNullable<Column<unknown>['shownFrom']>

const CELL_SHOWN_FROM: Record<Size, string> = {
  md: 'hidden @md:table-cell',
  xl: 'hidden @xl:table-cell',
  '2xl': 'hidden @2xl:table-cell',
  '3xl': 'hidden @3xl:table-cell',
}

const COL_SHOWN_FROM: Record<Size, string> = {
  md: 'hidden @md:table-column',
  xl: 'hidden @xl:table-column',
  '2xl': 'hidden @2xl:table-column',
  '3xl': 'hidden @3xl:table-column',
}

const HEADER_CELL = 'text-chat-text-2 font-medium px-1.5 py-0.5 text-start bg-chat-panel truncate top-0 sticky'
const CELL = 'px-1.5 py-0.5 truncate'
const ROW = 'border-b border-chat-line'
const ACTION_ROW =
  'border-b border-chat-line cursor-pointer trans-bg hover:bg-chat-fill aria-[current=true]:bg-chat-fill-strong outline-none focus-visible:[outline:0.125rem_solid_var(--chat-accent)] focus-visible:[outline-offset:-0.125rem]'

function readShownClass<Row>(column: Column<Row>, classes: Record<Size, string>): string {
  return column.shownFrom === undefined ? '' : classes[column.shownFrom]
}

function readWidthStyle<Row>(column: Column<Row>): JSX.CSSProperties | undefined {
  return column.width === undefined ? undefined : {width: `${column.width}px`}
}

const ROW_STEP: Record<string, (index: number, last: number) => number> = {
  ArrowDown: (index, last) => Math.min(index + 1, last),
  ArrowUp: (index) => Math.max(index - 1, 0),
  Home: () => 0,
  End: (_index, last) => last,
}

function readRowAt(row: HTMLTableRowElement, index: number): HTMLElement | undefined {
  const found = row.parentElement?.children.item(index)
  return found instanceof HTMLElement ? found : undefined
}

export function Table<Row>(props: TableProps<Row>): JSX.Element {
  const hintId = createUniqueId()
  const [focus, setFocus] = createStore<{key: string | undefined}>({key: undefined})
  const activeKey = createMemo(() => {
    const keys = props.rows.map((row) => props.readKey(row))
    return focus.key !== undefined && keys.includes(focus.key) ? focus.key : keys[0]
  })
  const actionable = (): boolean => props.onRowClick !== undefined
  const readTabIndex = (row: Row): number | undefined => {
    if (!actionable()) return undefined
    return props.readKey(row) === activeKey() ? 0 : -1
  }
  const describedBy = (): string | undefined => (actionable() && props.rowHint !== undefined ? hintId : undefined)
  const open = (row: Row): void => props.onRowClick?.(row)
  const moveWithKeys = (event: KeyboardEvent & {currentTarget: HTMLTableRowElement}, row: Row): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      open(row)
      return
    }
    const step = ROW_STEP[event.key]
    if (step === undefined) return
    event.preventDefault()
    readRowAt(event.currentTarget, step(event.currentTarget.sectionRowIndex, props.rows.length - 1))?.focus()
  }
  return (
    <div class="overscroll-contain @container flex-1 min-h-0 overflow-auto">
      <table
        aria-label={props.label}
        aria-busy={props.busy === true ? 'true' : undefined}
        class="text-chat-md text-chat-text font-chat w-full border-collapse table-fixed aria-busy:opacity-60"
      >
        <colgroup>
          <For each={props.columns}>
            {(column) => <col class={readShownClass(column, COL_SHOWN_FROM)} style={readWidthStyle(column)} />}
          </For>
        </colgroup>
        <thead>
          <tr class={ROW}>
            <For each={props.columns}>
              {(column) => (
                <th scope="col" class={[HEADER_CELL, readShownClass(column, CELL_SHOWN_FROM)].join(' ')}>
                  {column.header}
                </th>
              )}
            </For>
          </tr>
        </thead>
        <tbody>
          <Key each={props.rows} by={props.readKey}>
            {(row) => (
              <tr
                class={actionable() ? ACTION_ROW : ROW}
                tabIndex={readTabIndex(row())}
                aria-describedby={describedBy()}
                aria-current={props.readCurrent?.(row()) === true ? 'true' : undefined}
                onFocus={() => setFocus('key', props.readKey(row()))}
                onClick={() => open(row())}
                onKeyDown={(event) => moveWithKeys(event, row())}
              >
                <For each={props.columns}>
                  {(column) => (
                    <td class={[CELL, readShownClass(column, CELL_SHOWN_FROM)].join(' ')}>{column.cell(row())}</td>
                  )}
                </For>
              </tr>
            )}
          </Key>
        </tbody>
      </table>
      <Show when={actionable() && props.rowHint}>
        {(hint) => (
          <span id={hintId} class="sr-only">
            {hint()}
          </span>
        )}
      </Show>
      <Show when={props.more}>
        <div class="py-2 flex justify-center">
          <props.ui.Button
            size="small"
            variant="neutral"
            busy={props.loadingMore}
            disabled={props.loadingMore}
            onClick={() => props.onMore?.()}
          >
            Load more
          </props.ui.Button>
        </div>
      </Show>
    </div>
  )
}
