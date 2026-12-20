import {describe, expect, test} from 'vitest'
import {page, userEvent as browserInput} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createMemoryHistory} from '@tanstack/solid-router'
import {createFakeEngine} from '@internal/test-utils'
import {mountShell, shellEngine} from '../utils/mount-shell.js'

describe('logging in', () => {
  test('a user who opens the widget after a sign-in link already spent gets the code entry, which says so, a browser with no token logs in with the code the dev server prints, is told in the address bar when the engine revokes it, with the composer locked, a close on the login screen hands focus back to the launcher, and logging in again gives the composer its focus back', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine({loggedIn: false}))
    const history = createMemoryHistory({initialEntries: ['/']})
    const widget = await mountShell({engine, history, loginCode: '123456'})

    await user.click(await screen.findByRole('button', {name: 'Unauthorized. Authorize conciv'}))
    const spent = await screen.findByRole('dialog', {name: 'Authorize conciv'})
    const spentNotice = 'That sign-in link was already used or has expired. Enter the code your terminal prints.'
    expect(await within(spent).findByText(spentNotice)).toBeVisible()
    expect(within(spent).getByRole('textbox', {name: 'Digit 1 of 6'})).toBeVisible()
    await expect.poll(() => engine.loginCode()).toMatch(/^\d{6}$/)
    await user.click(within(spent).getByRole('link', {name: 'Close'}))
    await expect.element(page.getByRole('dialog', {name: 'Authorize conciv'})).not.toBeInTheDocument()

    const fab = await screen.findByRole('button', {name: 'Unauthorized. Authorize conciv'})
    await browserInput.pointer([{target: fab, keys: '[MouseLeft>]'}, {coords: {x: 20, y: 400}}, {keys: '[/MouseLeft]'}])
    await user.click(await screen.findByRole('button', {name: 'Unauthorized. Authorize conciv'}))
    expect(await screen.findByRole('dialog', {name: 'Authorize conciv'})).toBeVisible()
    await widget.run('close')
    await expect.element(page.getByRole('dialog', {name: 'Authorize conciv'})).not.toBeInTheDocument()
    await expect.element(page.getByRole('button', {name: 'Unauthorized. Authorize conciv'})).toHaveFocus()
    await user.click(screen.getByRole('button', {name: 'Unauthorized. Authorize conciv'}))
    const dialog = await screen.findByRole('dialog', {name: 'Authorize conciv'})
    expect(dialog).toBeVisible()
    expect(history.location.pathname).toBe('/login')

    const firstDigit = within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'})
    await user.click(firstDigit)
    const checking = engine.hold('auth.exchange')
    await user.keyboard('000000')
    await checking.started
    expect(within(dialog).getByRole('status')).toHaveTextContent('Authorizing…')
    expect(firstDigit).toBeDisabled()
    expect(within(dialog).getByRole('button', {name: 'Send a new code'})).toBeDisabled()
    checking.release()
    const mismatch = "That code didn't match. Check your terminal and try again."
    expect(await within(dialog).findByText(mismatch)).toBeVisible()
    await expect.element(firstDigit).toHaveFocus()
    expect(firstDigit).toBeEnabled()
    expect(within(dialog).getByRole('button', {name: 'Send a new code'})).toBeEnabled()
    await user.keyboard('0')
    await expect.poll(() => within(dialog).queryByText(mismatch)).toBeNull()
    await user.keyboard('00000')
    expect(await within(dialog).findByText(mismatch)).toBeVisible()
    for (const told of [mismatch, mismatch, 'That code expired. A new code was printed in your terminal.']) {
      await user.type(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}), '000000')
      expect(await within(dialog).findByText(told)).toBeVisible()
    }
    engine.drop()
    await user.type(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}), '000000')
    expect(await within(dialog).findByText('Something went wrong while authorizing. Please try again.')).toBeVisible()
    await user.click(within(dialog).getByRole('button', {name: 'Send a new code'}))
    expect(await within(dialog).findByText('Could not ask the dev server for a code. Please try again.')).toBeVisible()
    engine.recover()
    await user.click(within(dialog).getByRole('button', {name: 'Send a new code'}))
    expect(await within(dialog).findByText('A new code was printed in your terminal.')).toBeVisible()
    await expect.element(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'})).toHaveFocus()
    await user.keyboard(engine.loginCode())

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Minimize conciv chat'})).toBeVisible()
    expect(screen.queryByRole('dialog', {name: 'Authorize conciv'})).not.toBeInTheDocument()
    await expect.element(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    const session = history.location.pathname
    expect(session).toMatch(/^\/panel\/ses_[^/]+$/)
    engine.revokeBrowsers()
    const status = await screen.findByRole('group', {name: 'Status'})
    const lockedItem = await within(status).findByRole('button', {name: /no longer authorized to use conciv/})
    expect(screen.getAllByRole('button', {name: /no longer authorized/})[1]).toBeDisabled()
    const lockedComposer = screen.getByRole('textbox', {name: 'Message the conciv agent'})
    await user.type(lockedComposer, 'Ship it')
    expect(lockedComposer).toHaveTextContent('')
    expect(screen.queryByText('Ship it')).not.toBeInTheDocument()

    await user.hover(lockedItem)
    await expect.element(page.getByRole('group', {name: 'Status'}).getByRole('group')).toHaveTextContent('Log in')
    await user.click(lockedItem)
    const again = await screen.findByRole('dialog', {name: 'Authorize conciv'})
    expect(history.location.pathname).toBe(`${session}/login`)
    await expect.poll(() => engine.loginCode()).toMatch(/^\d{6}$/)
    await user.click(within(again).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard(engine.loginCode())
    await expect.element(screen.getByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    expect(history.location.pathname).toBe(session)
    expect(lockedItem).not.toBeInTheDocument()
  })
})
