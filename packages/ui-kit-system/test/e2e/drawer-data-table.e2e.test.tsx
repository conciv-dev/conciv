import {describe, expect, test} from 'vitest'
import {render, screen, waitFor, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createStore} from 'solid-js/store'
import {Show} from 'solid-js'
import {Button} from '../../src/button.js'
import {DataTable} from '../../src/data-table.js'
import {Drawer} from '../../src/drawer.js'

describe('details drawer', () => {
  test('the user opens the details by their trigger, reads the title, and Escape closes them back to the trigger', async () => {
    const user = userEvent.setup()
    render(() => (
      <Drawer.Root>
        <Drawer.Trigger asChild={(triggerProps) => <Button {...triggerProps()}>Show details</Button>} />
        <Drawer.Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content>
              <Drawer.Title>Request details</Drawer.Title>
              <Drawer.CloseTrigger />
            </Drawer.Content>
          </Drawer.Positioner>
        </Drawer.Portal>
      </Drawer.Root>
    ))
    const trigger = screen.getByRole('button', {name: 'Show details'})

    await user.click(trigger)
    const drawer = await screen.findByRole('dialog', {name: 'Request details'})
    expect(drawer).toBeVisible()
    expect(within(drawer).getByRole('button', {name: 'Close'})).toBeVisible()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', {name: 'Request details'})).not.toBeInTheDocument())
    expect(trigger).toHaveFocus()
  })
})

describe('requests table', () => {
  test('the user sorts the requests by duration, slowest first, tabs into the rows and opens the second one from the keyboard', async () => {
    const user = userEvent.setup()
    const [state, setState] = createStore({opened: ''})
    render(() => (
      <div class="flex flex-col h-60">
        <DataTable
          label="Requests"
          rows={[
            {id: 'r1', name: 'GET /api/users', durationMs: 40},
            {id: 'r2', name: 'POST /api/orders', durationMs: 910},
            {id: 'r3', name: 'GET /api/health', durationMs: 3},
          ]}
          columns={[
            {accessorKey: 'name', header: 'Name'},
            {accessorKey: 'durationMs', header: 'Duration'},
          ]}
          onRowClick={(row) => setState('opened', row.name)}
        />
        <Show when={state.opened}>{(name) => <p>Opened {name()}</p>}</Show>
      </div>
    ))
    const table = screen.getByRole('table', {name: 'Requests'})
    const duration = within(table).getByRole('columnheader', {name: 'Duration'})
    expect(duration).toHaveAttribute('aria-sort', 'none')

    await user.click(within(duration).getByRole('button', {name: 'Duration'}))
    expect(duration).toHaveAttribute('aria-sort', 'descending')
    const [firstRow, secondRow] = await waitFor(() => {
      const [, first, second] = within(table).getAllByRole('row')
      expect(first).toHaveTextContent('POST /api/orders')
      expect(second).toHaveTextContent('GET /api/users')
      return [first, second]
    })

    await user.tab()
    expect(firstRow).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(secondRow).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Opened GET /api/users')).toBeVisible()
  })
})
