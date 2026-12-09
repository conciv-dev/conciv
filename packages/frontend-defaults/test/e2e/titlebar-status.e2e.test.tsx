import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createFakeEngine} from '@internal/test-utils'
import {mountShell, shellEngine} from '../utils/mount-shell.js'
import {statusItemsPlugin} from '../utils/sample-plugins.js'

describe('status items in the address bar', () => {
  test('plugin items sit in the status toolbar by tone, show their label on hover, move with the keyboard, run or open their card, an item that goes away closes its card, and the address is selected whole on focus', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    await mountShell({engine, plugins: [statusItemsPlugin]})

    const status = await screen.findByRole('toolbar', {name: 'Status'})
    const first = within(status).getByRole('button', {name: 'Recording the page'})
    const second = within(status).getByRole('button', {name: 'Tests pass'})
    expect(within(status).getAllByRole('button')).toEqual([first, second])
    await user.hover(second)
    expect(await screen.findByRole('group', {name: 'Status'})).toHaveTextContent('Tests pass')
    second.focus()
    await user.keyboard('{ArrowLeft}')
    await expect.element(first).toHaveFocus()
    await user.keyboard('{Escape}')
    await expect.element(page.getByRole('group', {name: 'Status'})).not.toBeInTheDocument()
    await user.click(second)
    await user.click(second)
    expect(await screen.findByText('Tests opened')).toBeVisible()
    await user.click(first)
    const card = await screen.findByRole('group', {name: 'Status'})
    expect(within(card).getByText('Recording the page')).toBeVisible()
    await user.click(within(card).getByRole('button', {name: 'Stop'}))
    await expect.element(page.getByRole('button', {name: 'Recording the page'})).not.toBeInTheDocument()
    await expect.element(page.getByRole('group', {name: 'Status'})).not.toBeInTheDocument()
    const address = screen.getByRole('combobox', {name: 'Widget URL'})
    await user.click(address)
    expect(address).toHaveSelection('workspace/chat/new-session')
  })
})
