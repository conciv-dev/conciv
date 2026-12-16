import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createMemoryHistory} from '@tanstack/solid-router'
import {FakeLLM} from '@internal/test-utils'
import {SESSION_ADDRESS} from '../utils/sample-data.js'
import {paneEngine} from '../utils/sample-engines.js'
import {mountShell} from '../utils/mount-shell.js'

describe('the engine goes away for a moment', () => {
  test('a trusted page whose engine comes back before the page has drawn shows its session, a page it sends to the newest session while the engine is away says it cannot reach it and loads by itself once it is back, while the engine restarts Refresh waits and the lost-connection notice sits below the title bar with a Retry the user can click and a failed reply hides its error, and once it is back the error and its Retry return and Retry gets the new reply', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.text('Here is the page'),
      FakeLLM.failAfter(new Error('The model is unavailable')),
      FakeLLM.text('I am back'),
    )
    const history = createMemoryHistory({initialEntries: [SESSION_ADDRESS]})
    expect(await engine.connection.trust.requestTrust()).toBe(true)
    engine.drop()
    const mounted = mountShell({engine, history})
    engine.recover()
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await mounted

    const unreachable = "conciv couldn't reach the engine. Check that the dev server is still running."
    engine.drop()
    history.push('/panel?open=true')
    expect(await screen.findByText(unreachable)).toBeVisible()
    engine.recover()
    await expect.element(page.getByText(unreachable)).not.toBeInTheDocument()

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Read the page')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    expect(await screen.findByText('Here is the page')).toBeVisible()
    const refresh = page.getByRole('toolbar', {name: 'Message actions'}).getByRole('button', {name: 'Refresh'})
    await expect.element(refresh).toBeEnabled()

    engine.drop()
    const lost = page.getByRole('alert', {name: 'conciv lost connection to the engine.'})
    await expect.element(lost).toBeVisible()
    const headerBottom = page.getByRole('banner').element().getBoundingClientRect().bottom
    await expect.poll(() => lost.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(headerBottom)
    await lost.getByRole('button', {name: 'Retry'}).click()
    await expect.element(refresh).toBeDisabled()
    engine.recover()
    await expect.element(page.getByText('conciv lost connection to the engine.')).not.toBeInTheDocument()
    await expect.element(refresh).toBeEnabled()

    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Read it again')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    const failed = await screen.findByRole('alert', {name: 'The model is unavailable'})
    expect(within(failed).getByRole('button', {name: 'Retry'})).toBeVisible()

    engine.drop()
    await expect.element(page.getByText('conciv lost connection to the engine.', {exact: true})).toBeVisible()
    await expect.element(page.getByRole('alert', {name: 'The model is unavailable'})).not.toBeInTheDocument()
    engine.recover()
    const back = await screen.findByRole('alert', {name: 'The model is unavailable'})
    await user.click(within(back).getByRole('button', {name: 'Retry'}))

    const reply = await screen.findByRole('article', {name: 'Reply to: Read it again'})
    expect(await within(reply).findByText('I am back')).toBeVisible()
    expect(screen.queryByRole('alert', {name: 'The model is unavailable'})).not.toBeInTheDocument()
  })
})
