import {describe, expect, test} from 'vitest'
import {screen, waitFor, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {makeEngineRpcClient} from '@conciv/client'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {useFakeEngine} from '@internal/frontend-test-utils'
import {renderTestApp, servePluginBundle} from '@internal/frontend-test-utils/app'

describe('the Insights tab', () => {
  const SESSION = 'ses_checkout'
  const minutesAgo = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString()
  const INSIGHTS_BUILD = {
    id: 'insights',
    dist: import.meta.glob<string>(['../../dist/*.cjs', '../../dist/*.cjs.manifest.json'], {
      query: '?raw',
      import: 'default',
    }),
  }

  test('the user reads the stored logs, filters and opens one, then reads the runs with their summary, the sessions and the jobs', async () => {
    const user = userEvent.setup()
    const started = Date.now() - 5_000
    const second = Math.floor((Date.now() - 6 * 60_000) / 1_000) * 1_000
    const inSecond = (offset: number): string => new Date(second + offset).toISOString()
    const engine = useFakeEngine(
      createFakeEngine(
        servePluginBundle(INSIGHTS_BUILD, {
          sessions: [{id: SESSION, title: 'Fix the checkout'}],
          handlers: {
            jobs: {
              list: () => ({
                data: [
                  {
                    kind: 'shell',
                    id: 'job_install',
                    sessionID: SESSION,
                    status: 'completed',
                    title: 'Install the dependencies',
                    time: {started, completed: started + 2_000},
                    shellID: 'shell_install',
                    command: 'pnpm install --frozen-lockfile',
                  },
                ],
              }),
            },
          },
        }),
      ),
    )
    const rpc = makeEngineRpcClient(() => engine.connection)
    await rpc.logs.setLevel({level: 'debug', scope: 'all'})
    await rpc.logs.write({
      events: [
        {
          level: 'info',
          timestamp: minutesAgo(9),
          service: 'conciv-engine',
          fields: {message: '{"msg":"loading plugin","id":"insights"}'},
        },
        {level: 'info', timestamp: inSecond(-5_000), service: 'widget', fields: {message: 'The cache missed'}},
        {level: 'info', timestamp: inSecond(100), service: 'widget', fields: {message: 'The cache warmed'}},
        {level: 'info', timestamp: inSecond(200), service: 'widget', fields: {message: 'The cache missed'}},
        {level: 'info', timestamp: inSecond(300), service: 'widget', fields: {message: 'The cache warmed'}},
        {level: 'info', timestamp: inSecond(500), service: 'widget', fields: {message: 'The cache warmed'}},
        {
          level: 'info',
          timestamp: minutesAgo(4),
          service: 'engine',
          fields: {message: 'rpc sessions.list', rpc: {method: 'sessions.list'}},
        },
        {level: 'info', timestamp: minutesAgo(3), service: 'widget', fields: {message: 'The composer opened'}},
        {
          level: 'error',
          timestamp: minutesAgo(2),
          service: 'widget',
          fields: {message: 'The upload failed', file: 'cart.png', attempt: 2},
        },
        {level: 'warn', timestamp: minutesAgo(1), service: 'widget', fields: {message: 'The engine answered slowly'}},
      ],
    })
    await rpc.logs.setLevel({level: 'error', scope: 'all'})
    await rpc.sessions.model({sessionId: SESSION, model: 'opus-checkout'})
    engine.reply(FakeLLM.usage({inputTokens: 1_200, outputTokens: 300, totalCostUsd: 0.0123}), FakeLLM.text('Fixed'))
    await engine.synthetic(SESSION, {text: 'Fix the checkout'})
    engine.reply(FakeLLM.failAfter(new Error('The model refused the request')))
    await engine.synthetic(SESSION, {text: 'Try once more'})
    await renderTestApp({engine})

    await user.click(await screen.findByRole('tab', {name: 'Insights'}))
    const panel = await screen.findByRole('tabpanel', {name: 'Insights'})
    expect(await within(panel).findByRole('tab', {name: 'Logs', selected: true})).toBeVisible()
    expect(await within(panel).findByText('Widget logs below error are not kept')).toBeVisible()
    const logs = await within(panel).findByRole('table', {name: 'Logs'})
    expect(await within(logs).findByRole('cell', {name: 'The engine answered slowly'})).toBeVisible()
    expect(within(logs).getByRole('columnheader', {name: 'Message'})).toBeVisible()
    expect(
      within(logs)
        .getAllByRole('cell', {name: /^The /})
        .map((cell) => cell.textContent),
    ).toEqual([
      'The engine answered slowly',
      'The upload failed',
      'The composer opened',
      'The cache warmed ×3',
      'The cache missed',
      'The cache missed',
    ])
    expect(within(logs).getByRole('cell', {name: 'loading plugin'})).toBeVisible()
    const filters = within(panel).getByRole('toolbar', {name: 'Filters'})
    expect(within(logs).queryByRole('cell', {name: 'rpc sessions.list'})).not.toBeInTheDocument()
    await user.click(within(filters).getByRole('switch', {name: 'Engine calls'}))
    expect(await within(panel).findByRole('cell', {name: 'rpc sessions.list'})).toBeVisible()

    expect(within(panel).getByText('Widget logs below error are not kept')).toBeVisible()
    await user.click(within(panel).getByRole('button', {name: 'Keep info logs'}))
    await waitFor(() =>
      expect(within(panel).queryByText('Widget logs below error are not kept')).not.toBeInTheDocument(),
    )

    await user.click(within(filters).getByRole('button', {name: 'Level'}))
    await user.click(await screen.findByRole('menuitemcheckbox', {name: 'Error'}))
    const failed = await within(panel).findByRole('cell', {name: 'The upload failed'})
    expect(within(panel).queryByRole('cell', {name: 'The engine answered slowly'})).not.toBeInTheDocument()
    expect(within(panel).queryByRole('cell', {name: 'The composer opened'})).not.toBeInTheDocument()

    await user.click(failed)
    const details = await within(panel).findByRole('region', {name: 'Log details'})
    expect(within(details).getByText('Service')).toBeVisible()
    expect(within(details).getByText('widget')).toBeVisible()
    expect(within(details).getByText('Environment')).toBeVisible()

    await user.click(within(panel).getByRole('tab', {name: 'Runs'}))
    const runs = await within(panel).findByRole('table', {name: 'Runs'})
    expect(await within(runs).findByRole('cell', {name: 'The model refused the request'})).toBeVisible()
    expect(within(runs).getByRole('columnheader', {name: 'Cost'})).toBeVisible()
    expect(within(runs).getAllByRole('cell', {name: 'opus-checkout'})).toHaveLength(2)
    expect(within(runs).getByRole('cell', {name: '$0.0123'})).toBeVisible()
    expect(within(runs).getByRole('cell', {name: 'Failed'})).toBeVisible()
    expect(within(runs).getByRole('cell', {name: 'Completed'})).toBeVisible()
    expect(within(panel).getByText('2 runs loaded')).toBeVisible()
    expect(within(panel).getByText('1 failed')).toBeVisible()
    expect(within(panel).getByText('$0.0123 total')).toBeVisible()
    expect(within(panel).getByText(/^median /)).toBeVisible()
    expect(within(panel).getByText(/^slowest /)).toBeVisible()

    await user.click(within(panel).getByRole('tab', {name: 'Sessions'}))
    const sessions = await within(panel).findByRole('table', {name: 'Sessions'})
    expect(await within(sessions).findByRole('cell', {name: 'Fix the checkout'})).toBeVisible()

    await user.click(within(panel).getByRole('tab', {name: 'Jobs'}))
    expect(await within(panel).findByText('The jobs of this session')).toBeVisible()
    const jobs = await within(panel).findByRole('table', {name: 'Jobs'})
    expect(await within(jobs).findByRole('cell', {name: 'Install the dependencies'})).toBeVisible()
    expect(within(jobs).getByRole('cell', {name: 'pnpm install --frozen-lockfile'})).toBeVisible()
    expect(within(jobs).getByRole('cell', {name: 'Completed'})).toBeVisible()
  })
})
