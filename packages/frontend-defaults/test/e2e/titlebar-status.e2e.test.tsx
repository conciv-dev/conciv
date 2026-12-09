import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createFakeEngine} from '@internal/test-utils'
import {mountShell, shellEngine} from '../utils/mount-shell.js'
import {statusItemsPlugin} from '../utils/sample-plugins.js'

describe('status items in the address bar', () => {
  test('plugin items sit in the status group by tone, show their card on hover, take Tab in turn, fold on Escape, run on click, an item that goes away takes its card, and the address is selected whole on click', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    await mountShell({engine, plugins: [statusItemsPlugin]})

    const status = await screen.findByRole('group', {name: 'Status'})
    const card = page.getByRole('group', {name: 'Status'}).getByRole('group')
    const recording = within(status).getByRole('button', {name: 'Recording the page'})
    const tests = within(status).getByRole('button', {name: 'Tests pass'})
    expect(within(status).getAllByRole('button')).toEqual([recording, tests])
    await user.hover(recording)
    await expect.element(card).toHaveTextContent('Recording the page')
    await expect.element(card).toHaveTextContent('Stop recording')
    recording.focus()
    await user.tab()
    await expect.element(tests).toHaveFocus()
    await expect.element(card).toHaveTextContent('Tests pass')
    await user.tab({shift: true})
    await expect.element(recording).toHaveFocus()
    await user.keyboard('{Escape}')
    await expect.element(card).not.toBeInTheDocument()
    await user.click(tests)
    await user.click(tests)
    expect(await screen.findByText('Tests opened')).toBeVisible()
    await user.click(recording)
    await expect.element(page.getByRole('button', {name: 'Recording the page'})).not.toBeInTheDocument()
    await expect.element(card).not.toBeInTheDocument()
    const address = screen.getByRole('combobox', {name: 'Widget URL'})
    await user.click(address)
    expect(address).toHaveSelection('workspace/chat/new-session')
  })
})
