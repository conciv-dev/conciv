import {createMemo, createUniqueId, For, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {
  createSortedRowModel,
  columnSizingFeature,
  createTable,
  FlexRender,
  functionalUpdate,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  type ColumnDef,
  type RowData,
  type SortDirection,
  type SortingState,
  type Updater,
} from '@tanstack/solid-table'
import {VirtualList} from './virtual-list.js'

const FEATURES = tableFeatures({
  columnSizingFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, datetime: sortFn_datetime, text: sortFn_text},
})

export type DataTableFeatures = typeof FEATURES
export type DataTableColumn<Row extends RowData> = ColumnDef<DataTableFeatures, Row>

export type DataTableProps<Row extends RowData> = {
  rows: readonly Row[]
  columns: DataTableColumn<Row>[]
  label: string
  sorting?: SortingState
  onSortingChange?: (sorting: SortingState) => void
  onRowClick?: (row: Row) => void
  dense?: boolean
  headerMenu?: (columnId: string) => JSX.Element
}

const ROW_SIZE = 32
const DENSE_ROW_SIZE = 24
const TABLE = 'flex flex-col flex-1 min-h-0 text-[0.8125rem] text-chat-text font-chat'
const HEADER_ROW = 'grid shrink-0 border-b border-chat-line text-chat-text-2'
const HEADER_CELL = 'flex items-center gap-1 min-w-0 px-2 py-1.5 text-left font-medium'
const DENSE_HEADER_CELL = 'flex items-center gap-1 min-w-0 px-1.5 py-0.5 text-left font-medium'
const HEADER_LABEL = 'flex-1 min-w-0 truncate'
const SORT_BUTTON =
  'flex flex-1 items-center gap-1 min-w-0 p-0 border-0 bg-transparent text-left font-medium text-inherit cursor-pointer hover:text-chat-text-hi focus-ring'
const BODY_GROUP = 'flex flex-col flex-1 min-h-0'
const BODY = 'flex-1 min-h-0 overflow-y-auto'
const ROW =
  'grid items-center border-b border-chat-line trans-bg data-[action]:cursor-pointer data-[action]:hover:bg-chat-fill outline-none focus-visible:[outline:0.125rem_solid_var(--chat-accent)] focus-visible:[outline-offset:-0.125rem]'
const CELL = 'min-w-0 px-2 py-1.5 truncate'
const DENSE_CELL = 'min-w-0 px-1.5 py-0.5 truncate'
const ARIA_SORT = {asc: 'ascending', desc: 'descending'} as const
const SORT_MARK = {asc: '↑', desc: '↓'} as const

const NAVIGATION: Record<string, (index: number, last: number) => number> = {
  ArrowDown: (index, last) => Math.min(index + 1, last),
  ArrowUp: (index) => Math.max(index - 1, 0),
  Home: () => 0,
  End: (_index, last) => last,
}
const FIRST_BODY_ROW_INDEX = 2

type DataTableState = {
  sorting: SortingState
  active: number
  pending: number | undefined
  scrollToRow: ((index: number) => void) | undefined
}

function readAriaSort(direction: false | SortDirection): 'ascending' | 'descending' | 'none' {
  if (direction === false) return 'none'
  return ARIA_SORT[direction]
}

export function DataTable<Row extends RowData>(props: DataTableProps<Row>): JSX.Element {
  const [local, setLocal] = createStore<DataTableState>({
    sorting: [],
    active: 0,
    pending: undefined,
    scrollToRow: undefined,
  })
  const sorting = (): SortingState => props.sorting ?? local.sorting
  const table = createTable({
    features: FEATURES,
    get columns() {
      return props.columns
    },
    get data() {
      return props.rows
    },
    state: {
      get sorting() {
        return sorting()
      },
    },
    onSortingChange: (updater: Updater<SortingState>) => {
      const next = functionalUpdate(updater, sorting())
      setLocal('sorting', next)
      props.onSortingChange?.(next)
    },
  })
  const template = (): JSX.CSSProperties => ({
    'grid-template-columns': props.columns
      .map((column) => (column.size === undefined ? 'minmax(0, 1fr)' : `${column.size}px`))
      .join(' '),
  })
  const openRow = (row: Row): void => props.onRowClick?.(row)
  const rows = () => table.getRowModel().rows
  const positions = createMemo(() => new Map(rows().map((row, index) => [row.id, index])))
  const activeIndex = (): number => Math.min(local.active, Math.max(rows().length - 1, 0))
  const moveFocus = (from: HTMLElement, index: number): void => {
    local.scrollToRow?.(index)
    const target = from
      .closest('[role=rowgroup]')
      ?.querySelector<HTMLElement>(`[aria-rowindex="${index + FIRST_BODY_ROW_INDEX}"]`)
    if (target === null || target === undefined) {
      setLocal('pending', index)
      return
    }
    target.focus()
  }
  const navigate = (event: KeyboardEvent & {currentTarget: HTMLElement}, position: number, row: Row): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      openRow(row)
      return
    }
    const move = NAVIGATION[event.key]
    if (move === undefined) return
    event.preventDefault()
    const next = move(position, rows().length - 1)
    if (next !== position) moveFocus(event.currentTarget, next)
  }
  return (
    <div role="table" aria-label={props.label} aria-rowcount={rows().length + 1} class={TABLE}>
      <div role="rowgroup">
        <For each={table.getHeaderGroups()}>
          {(group) => (
            <div role="row" class={HEADER_ROW} style={template()}>
              <For each={group.headers}>
                {(header) => {
                  const direction = () => header.column.getIsSorted()
                  const labelId = createUniqueId()
                  return (
                    <div
                      role="columnheader"
                      aria-labelledby={labelId}
                      class={props.dense === true ? DENSE_HEADER_CELL : HEADER_CELL}
                      aria-sort={header.column.getCanSort() ? readAriaSort(direction()) : undefined}
                    >
                      <Show
                        when={header.column.getCanSort()}
                        fallback={
                          <span id={labelId} class={HEADER_LABEL}>
                            <FlexRender header={header} />
                          </span>
                        }
                      >
                        <button
                          id={labelId}
                          type="button"
                          class={SORT_BUTTON}
                          onClick={(event) => header.column.getToggleSortingHandler()?.(event)}
                        >
                          <FlexRender header={header} />
                          <Show when={direction()}>
                            {(sorted) => <span aria-hidden="true">{SORT_MARK[sorted()]}</span>}
                          </Show>
                        </button>
                      </Show>
                      {props.headerMenu?.(header.column.id)}
                    </div>
                  )
                }}
              </For>
            </div>
          )}
        </For>
      </div>
      <div role="rowgroup" class={BODY_GROUP}>
        <VirtualList
          class={BODY}
          rows={rows()}
          readKey={(row) => row.id}
          readSize={() => (props.dense === true ? DENSE_ROW_SIZE : ROW_SIZE)}
          onScroller={(scrollToRow) => setLocal('scrollToRow', () => scrollToRow)}
        >
          {(row) => {
            const position = (): number => positions().get(row.id) ?? 0
            return (
              <div
                role="row"
                aria-rowindex={position() + FIRST_BODY_ROW_INDEX}
                class={ROW}
                style={template()}
                data-action={props.onRowClick === undefined ? undefined : ''}
                tabIndex={position() === activeIndex() ? 0 : -1}
                ref={(element) => {
                  if (local.pending !== position()) return
                  setLocal('pending', undefined)
                  queueMicrotask(() => element.focus())
                }}
                onFocus={() => setLocal({active: position(), pending: undefined})}
                onClick={() => openRow(row.original)}
                onKeyDown={(event) => navigate(event, position(), row.original)}
              >
                <For each={row.getAllCells()}>
                  {(cell) => (
                    <div role="cell" class={props.dense === true ? DENSE_CELL : CELL}>
                      <FlexRender cell={cell} />
                    </div>
                  )}
                </For>
              </div>
            )
          }}
        </VirtualList>
      </div>
    </div>
  )
}
