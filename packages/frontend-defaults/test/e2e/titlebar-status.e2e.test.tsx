import {page} from 'vitest/browser'
import {describe, expect, test} from 'vitest'
import userEvent from '@testing-library/user-event'
import {createFakeEngine} from '@internal/test-utils'
import {screen, within} from '@solidjs/testing-library'
import {recordResizeLoops} from '../utils/resize-loops.js'
import {statusItemsPlugin} from '../utils/sample-plugins.js'
import {mountShell, shellEngine} from '../utils/mount-shell.js'
import {ENGINE_OUTDATED_MESSAGE} from '../../src/shell/engine-notice.js'

describe('status items in the address bar', () => {
  test('core and plugin items sit in the status group by tone, an older engine first, show their card on hover, take Tab in turn, fold on Escape, run on click, an item that goes away takes its card, and a click on the address selects all of it', async () => {
    const user = userEvent.setup()
    const loops = recordResizeLoops()
    const engine = shellEngine(createFakeEngine())
    engine.version('0.0.1')
    await mountShell({engine, plugins: [statusItemsPlugin]})

    const status = await screen.findByRole('group', {name: 'Status'})
    const card = page.getByRole('group', {name: 'Status detail'})
    const outdated = await within(status).findByRole('button', {name: ENGINE_OUTDATED_MESSAGE})
    const recording = await within(status).findByRole('button', {name: 'Recording the page'})
    const tests = await within(status).findByRole('button', {name: 'Tests pass'})
    expect(within(status).getAllByRole('button')).toEqual([outdated, recording, tests])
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
    const address = page.getByRole('combobox', {name: 'Widget URL'})
    await user.click(address.element())
    await expect.element(address).toHaveSelection('workspace/chat/new-session')
    await user.keyboard('chat')
    await expect.element(address).toHaveValue('chat')
    await expect.element(address).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{Escape}')
    await expect.element(address).toHaveAttribute('aria-expanded', 'false')
    await expect.element(address).toHaveValue('workspace/chat/new-session')
    await expect.element(address).toHaveFocus()
    await user.keyboard('{Escape}')
    await expect.element(address).not.toHaveFocus()
    expect(loops()).toEqual([])
  })
})
