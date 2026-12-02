import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {Show} from 'solid-js'
import {createStore} from 'solid-js/store'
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

function Requests() {
  const [state, setState] = createStore({opened: ''})
  return (
    <div class="flex flex-col gap-2 h-90 w-150">
      <DataTable
        label="Requests"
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
}
