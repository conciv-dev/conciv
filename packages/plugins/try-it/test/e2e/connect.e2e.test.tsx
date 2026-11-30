import {describe, expect} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import {page} from 'vitest/browser'
import {screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {Plugin} from '@conciv/frontend-plugin-api'
import {siteErrors} from '@conciv/errors'
import tryIt, {TrySession} from '../../src/plugin-experimental.js'

describe('connecting the widget to a local engine', () => {
  test('the visitor starts a try session through the host, is refused once and retries, then the cover shows the three steps with the session token, copies the connect command and the agent prompt, and points to the quickstart once the slow wait has passed', async () => {
    const user = userEvent.setup({delay: null})
    const token = crypto.randomUUID()
    const answers = [() => Promise.reject(siteErrors.TRY_SESSION_REFUSED()), () => Promise.resolve({token})]
    const trySession = Plugin.define({
      setup(ctx) {
        ctx.provide(TrySession, {
          start: () => {
            const next = answers.shift()
            if (next === undefined) throw siteErrors.TRY_SESSION_UNAVAILABLE()
            return next()
          },
        })
      },
    })
    await renderTestApp({
      engine: 'none',
      plugins: [
        {id: 'try-session', plugin: trySession},
        {id: '@conciv/plugin-try-it', plugin: tryIt, options: {probeMs: 50, slowMs: 200}},
      ],
    })

    expect(await screen.findByRole('heading', {name: 'Drive this page with your agent.'})).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Start a session'}))
    expect(await screen.findByText('The check that you are a person could not be verified.')).toBeVisible()
    expect(screen.queryByText('Copy the connect command')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', {name: 'Try again'}))

    expect(await screen.findByText('Copy the connect command')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Try again'})).not.toBeInTheDocument()
    expect(screen.queryByRole('link', {name: 'quickstart'})).not.toBeInTheDocument()
    expect(screen.getByText('Copy the connect command')).toBeVisible()
    expect(screen.getByText('Run it in your terminal')).toBeVisible()
    expect(screen.getByText("Approve Chrome's local-network prompt")).toBeVisible()
    expect(screen.getByText('Waiting for your agent…')).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText('1')).toBeVisible()
    expect(screen.getByText('2')).toBeVisible()
    expect(screen.getByText('3')).toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Copy connect command'}))
    expect(await navigator.clipboard.readText()).toBe(`npx @conciv/try --token ${token}`)
    await expect.element(page.getByText('1', {exact: true})).not.toBeInTheDocument()
    expect(screen.getByText('2')).toBeVisible()

    await user.click(screen.getByRole('button', {name: 'or hand it to your coding agent'}))
    await user.click(await screen.findByRole('button', {name: 'Copy agent prompt'}))
    expect(await navigator.clipboard.readText()).toContain(
      `Run \`npx @conciv/try --token ${token}\` and keep it running`,
    )

    expect(await screen.findByRole('link', {name: 'quickstart'})).toBeVisible()
    expect(screen.getByText('Waiting for your agent…')).toBeVisible()
    expect(screen.queryByText('Agent connected')).not.toBeInTheDocument()
  })

  test('on a host with no try session to start, the cover says so and offers no start', async () => {
    await renderTestApp({engine: 'none', plugins: [{id: '@conciv/plugin-try-it', plugin: tryIt}]})

    expect(await screen.findByRole('heading', {name: 'Drive this page with your agent.'})).toBeVisible()
    expect(await screen.findByText('A try session cannot start here.')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Start a session'})).not.toBeInTheDocument()
    expect(screen.queryByText('Copy the connect command')).not.toBeInTheDocument()
  })

  test('a visitor starts the engine beside one paired to another visitor, sees Agent connected, and the widget binds, trusted, to a session that greets them as connected', async ({
    createEngine,
  }) => {
    const token = crypto.randomUUID()
    await renderTestApp({
      engine: 'none',
      plugins: [{id: '@conciv/plugin-try-it', plugin: tryIt, options: {token, probeMs: 100, holdMs: 1_000}}],
    })
    expect(await screen.findByRole('heading', {name: 'Drive this page with your agent.'})).toBeVisible()

    await createEngine({}, {port: 'connect', token: crypto.randomUUID()})
    await createEngine({}, {port: 'connect', token})
    expect(await screen.findByText('Agent connected')).toBeVisible()
    expect(screen.queryByText('2')).not.toBeInTheDocument()
    expect(screen.queryByText('3')).not.toBeInTheDocument()
    expect(screen.queryByText('Waiting for your agent…')).not.toBeInTheDocument()

    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect(screen.queryByRole('heading', {name: 'Drive this page with your agent.'})).not.toBeInTheDocument()
    expect(await screen.findByText('Agent connected. It’s driving this page from your machine.')).toBeVisible()
    expect(screen.queryByText('How can I help you today?')).not.toBeInTheDocument()
    expect(screen.queryByText(/conciv couldn't connect to that workspace/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', {name: 'Authorize conciv'})).not.toBeInTheDocument()
  })

  test('an engine already running on a connect port binds the widget at once, with no connect steps on screen, and the session greets the user as connected', async ({
    createEngine,
  }) => {
    const token = crypto.randomUUID()
    await createEngine({}, {port: 'connect', token})
    await renderTestApp({engine: 'none', plugins: [{id: '@conciv/plugin-try-it', plugin: tryIt, options: {token}}]})

    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect(screen.queryByRole('heading', {name: 'Drive this page with your agent.'})).not.toBeInTheDocument()
    expect(screen.queryByText('Agent connected')).not.toBeInTheDocument()
    expect(await screen.findByText('Agent connected. It’s driving this page from your machine.')).toBeVisible()
    expect(screen.queryByText('How can I help you today?')).not.toBeInTheDocument()
  })
})
