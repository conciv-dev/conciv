import {For, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {
  createSortedRowModel,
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
}

const ROW_SIZE = 32
const TABLE = 'flex flex-col flex-1 min-h-0 text-[0.8125rem] text-chat-text font-chat'
const HEADER_ROW = 'grid shrink-0 border-b border-chat-line text-chat-text-2'
const HEADER_CELL = 'min-w-0 px-2 py-1.5 text-left font-medium'
const SORT_BUTTON =
  'flex items-center gap-1 w-full min-w-0 p-0 border-0 bg-transparent text-left font-medium text-inherit cursor-pointer hover:text-chat-text-hi focus-ring'
const BODY_GROUP = 'flex flex-col flex-1 min-h-0'
const BODY = 'flex-1 min-h-0 overflow-y-auto'
const ROW =
  'grid items-center border-b border-chat-line trans-bg data-[action]:cursor-pointer data-[action]:hover:bg-chat-fill outline-none focus-visible:[outline:0.125rem_solid_var(--chat-accent)] focus-visible:[outline-offset:-0.125rem]'
const CELL = 'min-w-0 px-2 py-1.5 truncate'
const ARIA_SORT = {asc: 'ascending', desc: 'descending'} as const
const SORT_MARK = {asc: '↑', desc: '↓'} as const

function readAriaSort(direction: false | SortDirection): 'ascending' | 'descending' | 'none' {
  if (direction === false) return 'none'
  return ARIA_SORT[direction]
}

export function DataTable<Row extends RowData>(props: DataTableProps<Row>): JSX.Element {
  const [local, setLocal] = createStore<{sorting: SortingState}>({sorting: []})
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
    'grid-template-columns': `repeat(${props.columns.length}, minmax(0, 1fr))`,
  })
  const openRow = (row: Row): void => props.onRowClick?.(row)
  return (
    <div role="table" aria-label={props.label} class={TABLE}>
      <div role="rowgroup">
        <For each={table.getHeaderGroups()}>
          {(group) => (
            <div role="row" class={HEADER_ROW} style={template()}>
              <For each={group.headers}>
                {(header) => {
                  const direction = () => header.column.getIsSorted()
                  return (
                    <div
                      role="columnheader"
                      class={HEADER_CELL}
                      aria-sort={header.column.getCanSort() ? readAriaSort(direction()) : undefined}
                    >
                      <Show when={header.column.getCanSort()} fallback={<FlexRender header={header} />}>
                        <button type="button" class={SORT_BUTTON} onClick={header.column.getToggleSortingHandler()}>
                          <FlexRender header={header} />
                          <Show when={direction()}>
                            {(sorted) => <span aria-hidden="true">{SORT_MARK[sorted()]}</span>}
                          </Show>
                        </button>
                      </Show>
                    </div>
                  )
                }}
              </For>
            </div>
          )}
        </For>
      </div>
      <div role="rowgroup" class={BODY_GROUP}>
        <VirtualList class={BODY} rows={table.getRowModel().rows} readKey={(row) => row.id} readSize={() => ROW_SIZE}>
          {(row) => (
            <div
              role="row"
              class={ROW}
              style={template()}
              data-action={props.onRowClick === undefined ? undefined : ''}
              tabIndex={props.onRowClick === undefined ? undefined : 0}
              onClick={() => openRow(row.original)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                openRow(row.original)
              }}
            >
              <For each={row.getAllCells()}>
                {(cell) => (
                  <div role="cell" class={CELL}>
                    <FlexRender cell={cell} />
                  </div>
                )}
              </For>
            </div>
          )}
        </VirtualList>
      </div>
    </div>
  )
}
