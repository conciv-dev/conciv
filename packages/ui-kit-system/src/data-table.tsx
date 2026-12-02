import {createMemo, createUniqueId, For, Show, untrack, type Accessor, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {Key} from '@solid-primitives/keyed'
import {
  createSortedRowModel,
  columnResizingFeature,
  columnSizingFeature,
  createTable,
  FlexRender,
  flexRender,
  functionalUpdate,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  type Cell,
  type CellContext,
  type Column,
  type ColumnDef,
  type ColumnSizingState,
  type Header,
  type RowData,
  type SortDirection,
  type SortingState,
  type Updater,
} from '@tanstack/solid-table'
import {VirtualList} from './virtual-list.js'

const FEATURES = tableFeatures({
  columnResizingFeature,
  columnSizingFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, datetime: sortFn_datetime, text: sortFn_text},
})

export type DataTableFeatures = typeof FEATURES
export type DataTableColumn<Row extends RowData> = ColumnDef<DataTableFeatures, Row>
export type DataTableColumnSizing = ColumnSizingState

export type DataTableProps<Row extends RowData> = {
  rows: readonly Row[]
  columns: DataTableColumn<Row>[]
  label: string
  sorting?: SortingState
  onSortingChange?: (sorting: SortingState) => void
  columnSizing?: DataTableColumnSizing
  onColumnSizingChange?: (sizing: DataTableColumnSizing) => void
  getRowId?: (row: Row) => string
  onRowClick?: (row: Row) => void
  onRowFocus?: (row: Row) => void
  dense?: boolean
  headerMenu?: (columnId: string) => JSX.Element
}

const ROW_SIZE = 32
const DENSE_ROW_SIZE = 24
const TABLE = 'flex flex-col flex-1 min-h-0 text-[0.8125rem] text-chat-text font-chat'
const HEADER_GROUP = 'shrink-0 overflow-hidden [scrollbar-gutter:stable]'
const HEADER_ROW = 'grid min-w-min border-b border-chat-line text-chat-text-2'
const HEADER_CELL = 'relative flex items-center gap-1 min-w-0 px-2 py-1.5 text-left font-medium'
const DENSE_HEADER_CELL = 'relative flex items-center gap-1 min-w-0 px-1.5 py-0.5 text-left font-medium'
const RESIZE_HANDLE =
  'absolute top-0 right-0 h-full w-1 cursor-col-resize touch-none select-none outline-none trans-bg hover:bg-chat-accent focus-visible:bg-chat-accent'
const HEADER_LABEL = 'flex-1 min-w-0 truncate'
const SORT_BUTTON =
  'flex flex-1 items-center gap-1 min-w-0 p-0 border-0 bg-transparent text-left font-medium text-inherit cursor-pointer hover:text-chat-text-hi focus-ring'
const BODY_GROUP = 'flex flex-col flex-1 min-h-0'
const BODY = 'flex-1 min-h-0 overflow-auto [scrollbar-gutter:stable]'
const ROW =
  'grid min-w-min items-center border-b border-chat-line trans-bg data-[action]:cursor-pointer data-[action]:hover:bg-chat-fill outline-none focus-visible:[outline:0.125rem_solid_var(--chat-accent)] focus-visible:[outline-offset:-0.125rem]'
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
const RESIZE_STEP: Record<string, number> = {ArrowLeft: -16, ArrowRight: 16}
const MIN_COLUMN_WIDTH = 48

type DataTableState = {
  sorting: SortingState
  columnSizing: DataTableColumnSizing
  active: string | undefined
  pending: number | undefined
  scrollToRow: ((index: number) => void) | undefined
}

function readMinWidth<Row extends RowData>(column: Column<DataTableFeatures, Row>): number {
  return column.columnDef.minSize ?? MIN_COLUMN_WIDTH
}

function followScroll(event: Event, target: Element | null | undefined): void {
  if (!(event.target instanceof Element) || target === null || target === undefined) return
  if (target.scrollLeft === event.target.scrollLeft) return
  target.scrollLeft = event.target.scrollLeft
}

function renderCell<Row extends RowData>(cell: Accessor<Cell<DataTableFeatures, Row>>): Accessor<JSX.Element> {
  const value = createMemo(() => cell().getValue())
  const template = createMemo(() => cell().column.columnDef.cell)
  const context: CellContext<DataTableFeatures, Row> = {
    get cell() {
      return cell()
    },
    get column() {
      return cell().column
    },
    get row() {
      return cell().row
    },
    get table() {
      return cell().table
    },
    get getValue() {
      const current = cell()
      return current.getValue.bind(current)
    },
    get renderValue() {
      const current = cell()
      return current.renderValue.bind(current)
    },
  }
  return createMemo(() => {
    value()
    const render = template()
    return untrack(() => flexRender(render, context))
  })
}

function readAriaSort(direction: false | SortDirection): 'ascending' | 'descending' | 'none' {
  if (direction === false) return 'none'
  return ARIA_SORT[direction]
}

export function DataTable<Row extends RowData>(props: DataTableProps<Row>): JSX.Element {
  const [local, setLocal] = createStore<DataTableState>({
    sorting: [],
    columnSizing: {},
    active: undefined,
    pending: undefined,
    scrollToRow: undefined,
  })
  const sorting = (): SortingState => props.sorting ?? local.sorting
  const columnSizing = (): DataTableColumnSizing => props.columnSizing ?? local.columnSizing
  const table = createTable({
    features: FEATURES,
    get columns() {
      return props.columns
    },
    get data() {
      return props.rows
    },
    get getRowId() {
      return props.getRowId
    },
    state: {
      get sorting() {
        return sorting()
      },
      get columnSizing() {
        return columnSizing()
      },
    },
    columnResizeMode: 'onChange',
    onSortingChange: (updater: Updater<SortingState>) => {
      const next = functionalUpdate(updater, sorting())
      setLocal('sorting', next)
      props.onSortingChange?.(next)
    },
    onColumnSizingChange: (updater: Updater<DataTableColumnSizing>) => {
      const next = functionalUpdate(updater, columnSizing())
      setLocal('columnSizing', next)
      props.onColumnSizingChange?.(next)
    },
  })
  const isSized = (column: Column<DataTableFeatures, Row>): boolean =>
    column.id in columnSizing() || column.columnDef.size !== undefined
  const template = (): JSX.CSSProperties => ({
    'grid-template-columns': table
      .getAllLeafColumns()
      .map((column) => (isSized(column) ? `${column.getSize()}px` : `minmax(${readMinWidth(column)}px, 1fr)`))
      .join(' '),
  })
  const resizeTo = (column: Column<DataTableFeatures, Row>, width: number): void => {
    const clamped = Math.min(Math.max(width, readMinWidth(column)), column.columnDef.maxSize ?? Number.MAX_SAFE_INTEGER)
    table.setColumnSizing((sizing) => ({...sizing, [column.id]: Math.round(clamped)}))
  }
  const fixWidth = (column: Column<DataTableFeatures, Row>, handle: HTMLElement): number => {
    if (isSized(column)) return column.getSize()
    const width = handle.parentElement?.getBoundingClientRect().width ?? column.getSize()
    resizeTo(column, width)
    return column.getSize()
  }
  const startResize = (header: Header<DataTableFeatures, Row>, event: MouseEvent | TouchEvent): void => {
    if (!(event.currentTarget instanceof HTMLElement)) return
    fixWidth(header.column, event.currentTarget)
    header.getResizeHandler(event.currentTarget.ownerDocument)(event)
  }
  const resizeWithKeys = (
    header: Header<DataTableFeatures, Row>,
    event: KeyboardEvent & {currentTarget: HTMLElement},
  ): void => {
    const step = RESIZE_STEP[event.key]
    if (step === undefined) return
    event.preventDefault()
    resizeTo(header.column, fixWidth(header.column, event.currentTarget) + step)
  }
  let headerGroup: HTMLDivElement | undefined
  let bodyGroup: HTMLDivElement | undefined
  const openRow = (row: Row): void => props.onRowClick?.(row)
  const rows = () => table.getRowModel().rows
  const activeId = (): string | undefined => {
    const active = local.active
    if (active !== undefined && active in table.getRowModel().rowsById) return active
    return rows()[0]?.id
  }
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
      <div
        role="rowgroup"
        class={HEADER_GROUP}
        ref={(element) => {
          headerGroup = element
        }}
        onScroll={(event) => followScroll(event, bodyGroup?.firstElementChild)}
      >
        <For each={table.getHeaderGroups()}>
          {(group) => (
            <div role="row" class={HEADER_ROW} style={template()}>
              <For each={group.headers}>
                {(header) => {
                  const direction = () => header.column.getIsSorted()
                  const labelId = createUniqueId()
                  const resizeLabelId = createUniqueId()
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
                      <Show when={header.column.getCanResize()}>
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          aria-labelledby={`${resizeLabelId} ${labelId}`}
                          aria-valuenow={isSized(header.column) ? header.column.getSize() : undefined}
                          aria-valuemin={readMinWidth(header.column)}
                          tabIndex={0}
                          class={RESIZE_HANDLE}
                          onMouseDown={(event) => startResize(header, event)}
                          onTouchStart={(event) => startResize(header, event)}
                          onKeyDown={(event) => resizeWithKeys(header, event)}
                        >
                          <span id={resizeLabelId} hidden>
                            Resize
                          </span>
                        </div>
                      </Show>
                    </div>
                  )
                }}
              </For>
            </div>
          )}
        </For>
      </div>
      <div
        role="rowgroup"
        class={BODY_GROUP}
        ref={(element) => {
          bodyGroup = element
        }}
        on:scroll={{capture: true, handleEvent: (event) => followScroll(event, headerGroup)}}
      >
        <VirtualList
          class={BODY}
          rows={rows()}
          readKey={(row) => row.id}
          readSize={() => (props.dense === true ? DENSE_ROW_SIZE : ROW_SIZE)}
          onScroller={(scrollToRow) => setLocal('scrollToRow', () => scrollToRow)}
        >
          {(row, position) => (
            <div
              role="row"
              aria-rowindex={position() + FIRST_BODY_ROW_INDEX}
              class={ROW}
              style={template()}
              data-action={props.onRowClick === undefined ? undefined : ''}
              tabIndex={row().id === activeId() ? 0 : -1}
              ref={(element) => {
                if (local.pending !== position()) return
                setLocal('pending', undefined)
                queueMicrotask(() => element.focus())
              }}
              onFocus={() => {
                setLocal({active: row().id, pending: undefined})
                props.onRowFocus?.(row().original)
              }}
              onClick={() => openRow(row().original)}
              onKeyDown={(event) => navigate(event, position(), row().original)}
            >
              <Key each={row().getAllCells()} by={(cell) => cell.column.id}>
                {(cell) => {
                  const content = renderCell(cell)
                  return (
                    <div role="cell" class={props.dense === true ? DENSE_CELL : CELL}>
                      {content()}
                    </div>
                  )
                }}
              </Key>
            </div>
          )}
        </VirtualList>
      </div>
    </div>
  )
}
