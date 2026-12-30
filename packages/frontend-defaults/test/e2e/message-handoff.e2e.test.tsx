import {expect, test} from 'vitest'
import {mountShell} from '../utils/mount-shell.js'
import userEvent from '@testing-library/user-event'
import {cleanup, screen} from '@solidjs/testing-library'
import {composerEngine} from '../utils/sample-engines.js'

test('a send interrupted before admission returns once ahead of the next browser draft', async () => {
  const user = userEvent.setup({delay: null})
  const id = `ses_${crypto.randomUUID()}`
  const engine = composerEngine({
    sessions: [{id, title: 'Interrupted'}],
    handlers: {
      chat: {
        send: async () => {
          throw new Error('delivery interrupted')
        },
      },
    },
  })
  const open = async () => {
    await mountShell({engine, drafts: 'browser', initialEntries: [`/panel/${id}?open=true`]})
    return screen.findByRole('textbox', {name: 'Message the conciv agent'})
  }
  const input = await open()
  const held = engine.hold('chat.send')
  await user.type(input, 'hi{Enter}')
  await held.started
  await user.type(input, 'history')
  expect(input.textContent).toBe('history')
  cleanup()
  held.release()
  const restored = await open()
  await expect.poll(() => restored.textContent).toMatch(/^hi\s*history$/)
  cleanup()
  const again = await open()
  await expect.poll(() => again.textContent).toMatch(/^hi\s*history$/)
})
