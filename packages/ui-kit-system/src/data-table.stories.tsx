import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {Show} from 'solid-js'
import {createStore} from 'solid-js/store'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {DataTable, type DataTableColumn} from './data-table.js'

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
