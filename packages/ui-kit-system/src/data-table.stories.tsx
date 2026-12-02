import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {Show} from 'solid-js'
import {createStore} from 'solid-js/store'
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
    await expect(within(table).getAllByRole('row')[1]).toHaveTextContent('GET/api/users2000 ms')
  },
}
