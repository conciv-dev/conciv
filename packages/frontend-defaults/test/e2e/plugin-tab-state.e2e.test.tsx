import {describe, expect, onTestFinished, test} from 'vitest'
import {cdp} from 'vitest/browser'
import {screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {paneEngine} from '../utils/sample-engines.js'
import {mountShell} from '../utils/mount-shell.js'
import {ledgerPlugin} from '../utils/ledger-plugin.js'

describe('a plugin asks where its tab stands', () => {
  test('its tab is closed while the widget is closed, open while listed, and visible while active in the open widget', async () => {
    const user = userEvent.setup()
    await mountShell({engine: paneEngine(), initialEntries: ['/'], plugins: [ledgerPlugin]})

    expect(await screen.findByText('Ledger: closed')).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    expect(await screen.findByText('Ledger: open')).toBeVisible()
    await user.click(await screen.findByRole('tab', {name: 'Ledger'}))
    expect(await screen.findByText('Ledger: visible')).toBeVisible()
    expect(await screen.findByText('Ledger shown: true')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Close chat'}))
    expect(await screen.findByText('Ledger: closed')).toBeVisible()
    expect(await screen.findByText('Ledger shown: false')).not.toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    expect(await screen.findByText('Ledger: visible')).toBeVisible()
    expect(await screen.findByText('Ledger shown: true')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Toggle ledger'}))
    expect(await screen.findByText('Ledger: open')).toBeVisible()
  })

  test('the user turns reduced motion off while the widget is open: its tab stays open, never opening', async () => {
    const user = userEvent.setup()
    const preferMotion = async (value: 'reduce' | 'no-preference') => {
      await cdp().send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value}]})
    }
    await mountShell({engine: paneEngine(), initialEntries: ['/'], plugins: [ledgerPlugin]})
    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    expect(await screen.findByText('Ledger: open')).toBeVisible()

    onTestFinished(() => preferMotion('reduce'))
    await preferMotion('no-preference')
    await new Promise((frame) => requestAnimationFrame(frame))

    expect(screen.getByText('Ledger: open')).toBeVisible()
  })
})
