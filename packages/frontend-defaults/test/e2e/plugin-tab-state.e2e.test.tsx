import {z} from 'zod'
import {ORPCError} from '@orpc/client'
import {cdp, page} from 'vitest/browser'
import {mountShell} from '../utils/mount-shell.js'
import userEvent from '@testing-library/user-event'
import {PANE_SESSION} from '../utils/sample-data.js'
import {paneEngine} from '../utils/sample-engines.js'
import {ledgerPlugin} from '../utils/ledger-plugin.js'
import {choosePlace} from '../utils/launcher-place.js'
import {cleanup, screen} from '@solidjs/testing-library'
import {Plugin, Slot} from '@conciv/frontend-plugin-api'
import {describe, expect, onTestFinished, test} from 'vitest'

describe('a plugin works the layout', () => {
  test('only Chat is offered while the engine has not yet said which plugins it has, and then its tab is open while listed once the widget opens, visible while active in the open widget, and closed while the widget is closed, and a draft it opens starts a new session whose composer holds the prompt, unsent, hiding its tab leaves a minimized widget minimized, and the settings page it opens from a minimized settings screen shows the widget again', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    const discovery = engine.hold('plugin.list')
    await mountShell({engine, initialEntries: ['/'], plugins: [ledgerPlugin]})
    await discovery.started

    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    expect(await screen.findByText('Ledger: open')).toBeVisible()
    await expect.element(page.getByRole('tab', {name: 'Chat'})).toBeVisible()
    expect(screen.queryByRole('tab', {name: 'Ledger'})).not.toBeInTheDocument()
    discovery.release()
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

    await user.click(screen.getByRole('button', {name: 'Draft the setup'}))
    await expect
      .element(page.getByRole('textbox', {name: 'Message the conciv agent'}))
      .toHaveTextContent('Set up the project')
    await expect
      .poll(() => engine.drafts())
      .toContainEqual(
        expect.objectContaining({sessionId: expect.not.stringMatching(PANE_SESSION), text: 'Set up the project'}),
      )
    expect(engine.sent()).toHaveLength(0)
    cleanup()

    await mountShell({
      engine: paneEngine(),
      initialEntries: [`/quick?panes=${JSON.stringify([PANE_SESSION])}&focus=0`],
      plugins: [ledgerPlugin],
    })

    expect(await screen.findByRole('dialog', {name: 'conciv quick terminal'})).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Toggle ledger'}))
    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByText('Ledger: visible')).toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Close chat'}))
    expect(await screen.findByText('Ledger: closed')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Hide ledger'}))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    expect(screen.getByText('Ledger: closed')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    expect(await screen.findByRole('tab', {name: 'Chat', selected: true})).toBeVisible()
    expect(await screen.findByText('Ledger: open')).toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Open the ledger settings'}))
    expect(await screen.findByText('The ledger settings page')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Close chat'}))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Open the ledger settings'}))
    expect(await screen.findByRole('button', {name: 'Minimize conciv chat'})).toBeVisible()
    expect(screen.getByText('The ledger settings page')).toBeVisible()
  })

  test('the user turns reduced motion off while the widget is open: its tab stays open, never opening; a drawer that closes says closing, then closed, and opening, then open, and a panel closed right after it leaves the dock ends closed', async () => {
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

    await choosePlace(user, 'Left')
    await user.click(screen.getByRole('button', {name: 'Close chat'}))
    expect(await screen.findByText('Ledger: closing')).toBeVisible()
    expect(await screen.findByText('Ledger: closed')).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Show conciv launcher'}))
    expect(await screen.findByText('Ledger: opening')).toBeVisible()
    expect(await screen.findByText('Ledger: open')).toBeVisible()
    await choosePlace(user, 'Floating')
    await user.click(screen.getByRole('button', {name: 'Close chat'}))
    expect(await screen.findByText('Ledger: closed')).toBeVisible()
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
          scope: 'server',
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
