import {describe, expect, onTestFinished, test} from 'vitest'
import {cdp} from 'vitest/browser'
import {screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {ORPCError} from '@orpc/client'
import {z} from 'zod'
import {Plugin, Slot} from '@conciv/frontend-plugin-api'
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

describe('a plugin store the engine keeps', () => {
  test('the engine answers the first read with an error, and the store still loads the saved value', async () => {
    const reads = {failed: false}
    const pinboard = Plugin.define({
      setup(ctx) {
        const pinned = ctx.storage.store('pinned', {
          schema: z.object({note: z.string()}),
          initial: {note: 'nothing yet'},
          scope: {server: ctx.servers.list()[0] ?? ''},
        })
        ctx.add(Slot, {
          at: 'page.overlay',
          hides: false,
          render: () => <p>{pinned.ready() ? `Pinned: ${pinned.value?.note}` : 'Pinned: loading'}</p>,
        })
      },
    })
    const engine = paneEngine({
      handlers: {
        settings: {
          all: () => {
            if (reads.failed)
              return {generation: 'fake', version: 1, value: {'plugin.pinboard.pinned': {note: 'Ship on Friday'}}}
            reads.failed = true
            throw new ORPCError('INTERNAL_SERVER_ERROR', {message: 'the settings file could not be read'})
          },
        },
      },
    })
    await mountShell({engine, initialEntries: ['/'], plugins: [{id: 'pinboard', plugin: pinboard}]})

    expect(await screen.findByText('Pinned: Ship on Friday')).toBeVisible()
    expect(reads.failed).toBe(true)
  })
})
