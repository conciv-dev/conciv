import {createMemo, splitProps, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createElementSize} from '@solid-primitives/resize-observer'
import type {InternalDataTableProps, InternalUi} from '@internal/frontend-app-api'

const REM = 16

export const CONTAINER = {md: 28 * REM, xl: 36 * REM, '2xl': 42 * REM, '3xl': 48 * REM}

export type ShownFrom = Readonly<Record<string, number>>

type FittedTableProps<Row extends Record<string, unknown>> = InternalDataTableProps<Row> & {
  readonly ui: InternalUi
  readonly shownFrom: ShownFrom
}

export function FittedTable<Row extends Record<string, unknown>>(props: FittedTableProps<Row>): JSX.Element {
  const [local, table] = splitProps(props, ['ui', 'shownFrom', 'columns'])
  const [box, setBox] = createStore<{element: HTMLElement | undefined}>({element: undefined})
  const size = createElementSize(() => box.element)
  const columns = createMemo(() =>
    local.columns.filter((column) => (size.width ?? 0) >= (local.shownFrom[column.id ?? ''] ?? 0)),
  )
  return (
    <div class="flex flex-1 flex-col min-h-0 min-w-0" ref={(element) => setBox('element', element)}>
      <local.ui.DataTable {...table} columns={columns()} />
    </div>
  )
}
