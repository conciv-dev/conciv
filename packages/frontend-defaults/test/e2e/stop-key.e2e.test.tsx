import {describe, expect, test} from 'vitest'
import {page, userEvent as browserInput} from 'vitest/browser'
import {screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {mountShell} from '../utils/mount-shell.js'
import {pressSettings} from '../utils/connection-card.js'
import {composerEngine} from '../utils/sample-engines.js'

describe('stopping the run with its own key', () => {
  test('the Stop button shows the key that stops the run, that key stops it, a selected draft is copied instead, and clearing the binding takes the hint away and leaves Escape', async () => {
    const stopKey = /^(Ctrl\+C|⌃ C)$/
    const user = userEvent.setup()
    const engine = composerEngine()
    const first = engine.gate()
    const second = engine.gate()
    await mountShell({engine})

    await pressSettings(user)
    await user.click(await screen.findByRole('tab', {name: 'Shortcuts'}))
    expect(await screen.findByRole('button', {name: 'Stop the run'})).toBeVisible()
    await pressSettings(user, 'page')

    await browserInput.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Take your time')
    await browserInput.keyboard('{Enter}')
    await first.started
    expect(await screen.findByRole('button', {name: 'Stop generating'})).toBeVisible()
    expect(await screen.findByText(stopKey)).toBeVisible()

    await browserInput.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Copy me')
    await browserInput.tripleClick(screen.getByRole('textbox', {name: 'Message the conciv agent'}))
    await browserInput.keyboard('{Control>}c{/Control}')
    expect(screen.getByRole('button', {name: 'Stop generating'})).toBeVisible()
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toHaveTextContent('Copy me')

    await browserInput.keyboard('{ArrowRight}')
    await browserInput.keyboard('{Control>}c{/Control}')
    expect(await screen.findByRole('button', {name: 'Send message'})).toBeVisible()

    await pressSettings(user)
    await user.click(await screen.findByRole('tab', {name: 'Shortcuts'}))
    await user.click(await screen.findByRole('button', {name: 'Clear Stop the run'}))
    expect(await screen.findByText('Add shortcut')).toBeVisible()
    await pressSettings(user, 'page')

    await browserInput.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Once more')
    await browserInput.keyboard('{Enter}')
    await second.started
    expect(await screen.findByRole('button', {name: 'Stop generating'})).toBeVisible()
    await expect.element(page.getByText(stopKey)).not.toBeInTheDocument()
    await browserInput.keyboard('{Control>}c{/Control}')
    expect(screen.getByRole('button', {name: 'Stop generating'})).toBeVisible()
    await browserInput.keyboard('{Escape}')
    expect(await screen.findByRole('button', {name: 'Send message'})).toBeVisible()
  })
})
