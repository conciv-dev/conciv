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
    const logs = await within(panel).findByRole('region', {name: 'Logs'})
    expect(await within(logs).findByRole('button', {name: 'The engine answered slowly'})).toBeVisible()
    const [newest, middle, oldest] = within(logs).getAllByRole('button')
    expect(newest).toHaveAccessibleName('The engine answered slowly')
    expect(middle).toHaveAccessibleName('The upload failed')
    expect(oldest).toHaveAccessibleName('The composer opened')

    expect(within(panel).getByText('Widget logs below error are not kept')).toBeVisible()
    await user.click(within(panel).getByRole('button', {name: 'Keep info logs'}))
    await waitFor(() =>
      expect(within(panel).queryByText('Widget logs below error are not kept')).not.toBeInTheDocument(),
    )

    await user.click(within(panel).getByRole('button', {name: 'Level'}))
    await user.click(await screen.findByRole('menuitemcheckbox', {name: 'Error'}))
    const failed = await within(panel).findByRole('button', {name: 'The upload failed'})
    expect(within(panel).queryByRole('button', {name: 'The engine answered slowly'})).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', {name: 'The composer opened'})).not.toBeInTheDocument()

    await user.click(failed)
    expect(await within(panel).findByText('Service')).toBeVisible()
    expect(within(panel).getByText('widget')).toBeVisible()
    expect(within(panel).getByText('Environment')).toBeVisible()

    await user.click(within(panel).getByRole('tab', {name: 'Runs'}))
    const runs = await within(panel).findByRole('region', {name: 'Runs'})
    expect(await within(runs).findByText('The model refused the request')).toBeVisible()
    expect(within(runs).getAllByText('opus-checkout')).toHaveLength(2)
    expect(within(runs).getByText('$0.0123')).toBeVisible()
    expect(within(runs).getByText('Failed')).toBeVisible()
    expect(within(runs).getByText('Completed')).toBeVisible()
    const summary = within(panel).getByRole('region', {name: 'Of the 2 runs loaded'})
    expect(within(summary).getByText('1 failed')).toBeVisible()
    expect(within(summary).getByText('$0.0123 total')).toBeVisible()
    expect(within(summary).getByText(/^Median /)).toBeVisible()
    expect(within(summary).getByText(/^Slowest /)).toBeVisible()

    await user.click(within(panel).getByRole('tab', {name: 'Sessions'}))
    const sessions = await within(panel).findByRole('region', {name: 'Sessions'})
    expect(await within(sessions).findByText('Fix the checkout')).toBeVisible()
    expect(within(sessions).getByText('opus-checkout')).toBeVisible()

    await user.click(within(panel).getByRole('tab', {name: 'Jobs'}))
    expect(await within(panel).findByText('The jobs of this session')).toBeVisible()
    const jobs = await within(panel).findByRole('region', {name: 'Jobs'})
    expect(await within(jobs).findByText('Install the dependencies')).toBeVisible()
    expect(within(jobs).getByText('pnpm install --frozen-lockfile')).toBeVisible()
    expect(within(jobs).getByText('Completed')).toBeVisible()
  })
})
