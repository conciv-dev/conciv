import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {createMemo, createResource, Show, Suspense} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createTimer} from '@solid-primitives/timer'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import Ellipsis from 'lucide-solid/icons/ellipsis'
import {Button} from './button.js'
import {DataTable, type DataTableColumn, type DataTableColumnSizing} from './data-table.js'
import {Menu} from './menu.js'

const meta: Meta = {title: 'ui-kit-system/DataTable'}
export default meta
type Story = StoryObj

type Request = {id: string; method: string; path: string; status: number; durationMs: number}

const METHODS = ['GET', 'POST', 'PUT', 'DELETE']
const PATHS = ['/api/users', '/api/orders', '/api/health', '/api/session', '/api/plugins']

const REQUESTS: Request[] = Array.from({length: 500}, (_, index) => ({
  id: `request-${index}`,
  method: METHODS[index % METHODS.length] ?? 'GET',
  path: PATHS[index % PATHS.length] ?? '/',
  status: index % 17 === 0 ? 500 : 200,
  durationMs: (index * 37) % 1200,
}))

const COLUMNS: DataTableColumn<Request>[] = [
  {accessorKey: 'method', header: 'Method'},
  {accessorKey: 'path', header: 'Path'},
  {accessorKey: 'status', header: 'Status'},
  {accessorKey: 'durationMs', header: 'Duration', cell: (context) => `${context.getValue()} ms`},
]

function Requests(props: {dense?: boolean}) {
  const [state, setState] = createStore({opened: ''})
  return (
    <div class="flex flex-col gap-2 h-90 w-150">
      <DataTable
        label="Requests"
        dense={props.dense}
        rows={REQUESTS}
        columns={COLUMNS}
        onRowClick={(row) => setState('opened', `${row.method} ${row.path}`)}
      />
      <Show when={state.opened}>{(opened) => <p class="text-chat-text-2 m-0">Opened {opened()}</p>}</Show>
    </div>
  )
}

export const Sortable: Story = {
  render: () => <Requests />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const table = canvas.getByRole('table', {name: 'Requests'})
    const duration = within(table).getByRole('columnheader', {name: 'Duration'})
    await expect(duration).toHaveAttribute('aria-sort', 'none')

    await userEvent.click(within(duration).getByRole('button', {name: 'Duration'}))
    await expect(duration).toHaveAttribute('aria-sort', 'descending')
    const [firstRow, secondRow] = await waitFor(() => {
      const [, first, second] = within(table).getAllByRole('row')
      expect(first).toHaveTextContent('DELETE/api/health2001199 ms')
      expect(second).toHaveTextContent('PUT/api/plugins2001198 ms')
      return [first, second]
    })

    await userEvent.tab()
    await expect(within(duration).getByRole('separator', {name: 'Resize Duration'})).toHaveFocus()
    await userEvent.tab()
    await expect(firstRow).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    await expect(secondRow).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByText('Opened PUT /api/plugins')).toBeVisible()
  },
}

export const Dense: Story = {
  render: () => <Requests dense />,
  play: async ({canvasElement}) => {
    const table = within(canvasElement).getByRole('table', {name: 'Requests'})
    await expect(within(table).getByRole('columnheader', {name: 'Duration'})).toBeVisible()
  },
}

function RemovableColumns() {
  const [state, setState] = createStore({columns: COLUMNS})
  const removeColumn = (columnId: string): void =>
    setState(
      'columns',
      state.columns.filter((column) => !('accessorKey' in column) || column.accessorKey !== columnId),
    )
  return (
    <div class="flex flex-col h-90 w-150">
      <DataTable
        label="Requests"
        rows={REQUESTS}
        columns={state.columns}
        headerMenu={(columnId) => (
          <Menu.Root onSelect={() => removeColumn(columnId)}>
            <Menu.Trigger
              asChild={(triggerProps) => (
                <Button {...triggerProps()} variant="ghost" size="icon-xs" aria-label={`${columnId} column menu`}>
                  <Ellipsis size={14} />
                </Button>
              )}
            />
            <Menu.Positioner>
              <Menu.Content>
                <Menu.Item value="remove">Remove column</Menu.Item>
              </Menu.Content>
            </Menu.Positioner>
          </Menu.Root>
        )}
      />
    </div>
  )
}

export const HeaderMenu: Story = {
  render: () => <RemovableColumns />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const table = canvas.getByRole('table', {name: 'Requests'})
    await expect(within(table).getByRole('columnheader', {name: 'Status'})).toBeVisible()
    await userEvent.click(within(table).getByRole('button', {name: 'status column menu'}))
    await userEvent.click(await canvas.findByRole('menuitem', {name: 'Remove column'}))
    await waitFor(() => expect(within(table).queryByRole('button', {name: 'Status'})).not.toBeInTheDocument())
    await expect(within(table).getByRole('button', {name: 'Duration'})).toBeVisible()
  },
}

function ResizableColumns() {
  const [state, setState] = createStore<{sizing: DataTableColumnSizing}>({sizing: {}})
  return (
    <div class="flex flex-col gap-2 h-90 w-150">
      <DataTable
        label="Requests"
        rows={REQUESTS}
        columns={COLUMNS.map((column) => ({...column, size: 120}))}
        columnSizing={state.sizing}
        onColumnSizingChange={(sizing) => setState('sizing', sizing)}
      />
      <p class="text-chat-text-2 m-0">Duration width {state.sizing.durationMs ?? 'unset'}</p>
    </div>
  )
}

export const Resizable: Story = {
  render: () => <ResizableColumns />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const table = canvas.getByRole('table', {name: 'Requests'})
    await expect(within(table).getByRole('columnheader', {name: 'Duration'})).toBeVisible()
    const handle = within(table).getByRole('separator', {name: 'Resize Duration'})
    await expect(handle).toHaveAttribute('aria-valuenow', '120')

    handle.focus()
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    await expect(handle).toHaveAttribute('aria-valuenow', '152')
    await expect(canvas.getByText('Duration width 152')).toBeVisible()

    await userEvent.keyboard('{ArrowLeft}')
    await expect(canvas.getByText('Duration width 136')).toBeVisible()

    await userEvent.keyboard('{ArrowRight}'.repeat(10))
    await expect(canvas.getByText('Duration width 296')).toBeVisible()
    await userEvent.tab({shift: true})
    await expect(within(table).getByRole('button', {name: 'Duration'})).toHaveFocus()
    await userEvent.tab()
    await expect(handle).toHaveFocus()
    await expect(within(table).getAllByRole('row')[1]).toHaveTextContent('GET/api/users5000 ms')
  },
}

const ROW_COUNT = 5000
const SHIFT = 50
const STREAM_INTERVAL = 100

function buildRequests(swaps: number): Request[] {
  return Array.from({length: ROW_COUNT}, (_, index) => {
    const serial = index + swaps * SHIFT
    return {
      id: `request-${serial}`,
      method: METHODS[serial % METHODS.length] ?? 'GET',
      path: PATHS[serial % PATHS.length] ?? '/',
      status: serial % 17 === 0 ? 500 : 200,
      durationMs: (serial * 37) % 1200,
    }
  })
}

function insertedRequest(serial: number): Request {
  return {id: `inserted-${serial}`, method: 'POST', path: '/api/inserted', status: 201, durationMs: serial}
}

function LiveRequests() {
  const [state, setState] = createStore({swaps: 0, inserted: 0, streaming: false, opened: ''})
  const base = createMemo(() => buildRequests(state.swaps))
  const rows = createMemo(() => {
    const inserted = state.inserted
    return [...Array.from({length: inserted}, (_, index) => insertedRequest(inserted - index)), ...base()]
  })
  const insert = (): void => {
    setState('inserted', (count) => count + 1)
  }
  createTimer(insert, () => (state.streaming ? STREAM_INTERVAL : false), setInterval)
  return (
    <div class="flex flex-col gap-2 h-90 w-150">
      <div class="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => setState('swaps', state.swaps + 1)}>
          Swap rows
        </Button>
        <Button variant="outline" size="sm" onMouseDown={(event) => event.preventDefault()} onClick={insert}>
          Insert row
        </Button>
        <Button variant="outline" size="sm" onClick={() => setState('streaming', !state.streaming)}>
          {state.streaming ? 'Stop inserting' : 'Insert every 100ms'}
        </Button>
      </div>
      <DataTable
        label="Requests"
        rows={rows()}
        columns={COLUMNS}
        getRowId={(row) => row.id}
        onRowClick={(row) => setState('opened', `${row.method} ${row.path}`)}
      />
      <Show when={state.opened}>{(opened) => <p class="text-chat-text-2 m-0">Opened {opened()}</p>}</Show>
    </div>
  )
}

export const ManyRows: Story = {
  render: () => <LiveRequests />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const table = canvas.getByRole('table', {name: 'Requests'})
    await expect(table).toHaveAttribute('aria-rowcount', `${ROW_COUNT + 1}`)
    await expect(within(table).getAllByRole('row')[1]).toHaveTextContent('GET/api/users5000 ms')

    await userEvent.click(canvas.getByRole('button', {name: 'Swap rows'}))
    await waitFor(() => expect(within(table).getAllByRole('row')[1]).toHaveTextContent('PUT/api/users200650 ms'))
    await expect(table).toHaveAttribute('aria-rowcount', `${ROW_COUNT + 1}`)

    const [, firstRow, secondRow] = within(table).getAllByRole('row')
    if (firstRow === undefined || secondRow === undefined) throw new Error('The table drew no rows')
    await userEvent.click(firstRow)
    await expect(canvas.getByText('Opened PUT /api/users')).toBeVisible()
    await userEvent.keyboard('{ArrowDown}')
    await expect(secondRow).toHaveFocus()
    const duration = within(secondRow).getAllByRole('cell')[3]
    const durationText = duration?.firstChild

    await userEvent.click(canvas.getByRole('button', {name: 'Insert row'}))
    await waitFor(() => expect(within(table).getAllByRole('row')[1]).toHaveTextContent('POST/api/inserted2011 ms'))
    await expect(table).toHaveAttribute('aria-rowcount', `${ROW_COUNT + 2}`)
    await expect(within(table).getAllByRole('row')[3]).toBe(secondRow)
    await expect(within(secondRow).getAllByRole('cell')[3]?.firstChild).toBe(durationText)
    await expect(durationText?.isConnected).toBe(true)
    await expect(secondRow).toHaveFocus()
    await userEvent.click(secondRow)
    await expect(canvas.getByText('Opened DELETE /api/orders')).toBeVisible()
  },
}

function FocusedRequest() {
  const [state, setState] = createStore({focused: ''})
  return (
    <div class="flex flex-col gap-2 h-90 w-150">
      <DataTable
        label="Requests"
        rows={REQUESTS}
        columns={COLUMNS}
        getRowId={(row) => row.id}
        onRowFocus={(row) => setState('focused', `${row.method} ${row.path}`)}
      />
      <p class="text-chat-text-2 m-0">Showing {state.focused === '' ? 'nothing' : state.focused}</p>
    </div>
  )
}

export const FollowsFocus: Story = {
  render: () => <FocusedRequest />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Showing nothing')).toBeVisible()
    const [, firstRow] = within(canvas.getByRole('table', {name: 'Requests'})).getAllByRole('row')
    if (firstRow === undefined) throw new Error('The table drew no rows')
    await userEvent.click(firstRow)
    await expect(canvas.getByText('Showing GET /api/users')).toBeVisible()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}')
    await expect(canvas.getByText('Showing PUT /api/health')).toBeVisible()
    await userEvent.keyboard('{ArrowUp}')
    await expect(canvas.getByText('Showing POST /api/orders')).toBeVisible()
  },
}

function HiddenPanel() {
  const [state, setState] = createStore({shown: false})
  return (
    <div class="flex flex-col gap-2 h-90 w-150">
      <Button variant="outline" size="sm" class="self-start" onClick={() => setState('shown', !state.shown)}>
        {state.shown ? 'Hide requests' : 'Show requests'}
      </Button>
      <div class={state.shown ? 'flex flex-col flex-1 min-h-0' : 'hidden'}>
        <DataTable label="Requests" rows={REQUESTS} columns={COLUMNS} getRowId={(row) => row.id} />
      </div>
    </div>
  )
}

export const FirstPaint: Story = {
  render: () => <HiddenPanel />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('table', {name: 'Requests'})).toBeNull()
    await userEvent.click(canvas.getByRole('button', {name: 'Show requests'}))
    const table = await canvas.findByRole('table', {name: 'Requests'})
    await waitFor(() => expect(within(table).getAllByRole('row')[1]).toHaveTextContent('GET/api/users5000 ms'))
  },
}

function LoadingPanel() {
  const [state, setState] = createStore<{phase: 'loading' | 'loaded'; count: number}>({phase: 'loading', count: 0})
  const rows = createMemo(() => REQUESTS.slice(0, state.count))
  const [panel] = createResource(
    () => state.phase,
    (phase) => (phase === 'loaded' ? 'Requests loaded' : new Promise<string>(() => undefined)),
  )
  return (
    <div class="flex flex-col gap-2 h-90 w-150">
      <div class="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => setState('count', state.count + 1)}>
          Add request
        </Button>
        <Button variant="outline" size="sm" onClick={() => setState('phase', 'loaded')}>
          Finish loading
        </Button>
      </div>
      <Suspense fallback={<p class="text-chat-text-2 m-0">Loading requests</p>}>
        <p class="text-chat-text-2 m-0">{panel()}</p>
        <DataTable label="Requests" dense rows={rows()} columns={COLUMNS} getRowId={(row) => row.id} />
      </Suspense>
    </div>
  )
}

export const FirstRowWhileLoading: Story = {
  render: () => <LoadingPanel />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText('Loading requests')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'Add request'}))
    await userEvent.click(canvas.getByRole('button', {name: 'Finish loading'}))
    const table = await canvas.findByRole('table', {name: 'Requests'})
    await expect(table).toHaveAttribute('aria-rowcount', '2')
    await waitFor(() => expect(within(table).getAllByRole('row')[1]).toHaveTextContent('GET/api/users5000 ms'))
    await userEvent.click(canvas.getByRole('button', {name: 'Add request'}))
    await waitFor(() => expect(within(table).getAllByRole('row')[2]).toHaveTextContent('POST/api/orders20037 ms'))
  },
}
