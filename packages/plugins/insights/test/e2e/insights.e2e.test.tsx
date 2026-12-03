import {describe, expect, onTestFinished, test, vi} from 'vitest'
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

  test('the user reads the overview of cost, runs and errors over a range, then the stored logs, filters and opens one, then reads the runs with their summary, the sessions and the jobs', async () => {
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
          timestamp: minutesAgo(20),
          service: 'widget',
          fields: {message: 'The upload failed', file: 'cart.png', attempt: 2},
        },
        {level: 'fatal', timestamp: minutesAgo(50), service: 'engine', fields: {message: 'The engine crashed'}},
        {level: 'warn', timestamp: minutesAgo(1), service: 'widget', fields: {message: 'The engine answered slowly'}},
      ],
    })
    await rpc.logs.setLevel({level: 'error', scope: 'all'})
    await rpc.sessions.model({sessionId: SESSION, model: 'opus-checkout'})
    vi.setSystemTime(Date.now() - 40 * 60_000)
    onTestFinished(() => {
      vi.useRealTimers()
    })
    engine.reply(FakeLLM.usage({inputTokens: 1_200, outputTokens: 300, totalCostUsd: 0.0123}), FakeLLM.text('Fixed'))
    await engine.synthetic(SESSION, {text: 'Fix the checkout'})
    vi.useRealTimers()
    engine.reply(FakeLLM.failAfter(new Error('The model refused the request')))
    await engine.synthetic(SESSION, {text: 'Try once more'})
    await renderTestApp({engine})

    await user.click(await screen.findByRole('tab', {name: 'Insights'}))
    const panel = await screen.findByRole('tabpanel', {name: 'Insights'})
    expect(await within(panel).findByRole('tab', {name: 'Overview', selected: true})).toBeVisible()
    const tile = (name: string) => within(panel).getByRole('group', {name})
    expect(await within(await within(panel).findByRole('group', {name: 'Cost'})).findByText('$0.01')).toBeVisible()
    expect(within(tile('Runs')).getByText('2')).toBeVisible()
    expect(within(tile('Failed runs')).getByText('1')).toBeVisible()
    expect(within(tile('Errors')).getByText('2')).toBeVisible()
    expect(within(panel).getByRole('img', {name: 'Cost over time, last 24 hours'})).toBeVisible()
    expect(within(panel).getByRole('img', {name: 'Runs over time, last 24 hours'})).toBeVisible()
    expect(within(panel).getByRole('img', {name: 'Errors by service, last 24 hours'})).toBeVisible()

    const overviewFilters = within(panel).getByRole('toolbar', {name: 'Filters'})
    await user.click(within(overviewFilters).getByRole('combobox', {name: 'Time range'}))
    await user.click(await screen.findByRole('option', {name: 'Last 15 minutes'}))
    await waitFor(() => expect(within(tile('Cost')).getByText('$0.00')).toBeVisible())
    expect(within(tile('Runs')).getByText('1')).toBeVisible()
    expect(within(tile('Failed runs')).getByText('1')).toBeVisible()
    expect(within(tile('Errors')).getByText('0')).toBeVisible()
    const errorsBox = within(panel).getByRole('region', {name: 'Errors by service'})
    expect(within(errorsBox).getByText('No errors in the last 15 minutes.')).toBeVisible()
    expect(within(panel).getByText('No cost recorded in the last 15 minutes.')).toBeVisible()
    expect(within(panel).getByRole('img', {name: 'Runs over time, last 15 minutes'})).toBeVisible()

    await user.click(within(overviewFilters).getByRole('combobox', {name: 'Time range'}))
    await user.click(await screen.findByRole('option', {name: 'Last 24 hours'}))
    const runsChart = await within(panel).findByRole('img', {name: 'Runs over time, last 24 hours'})
    const runsBox = within(panel).getByRole('region', {name: 'Runs over time'})
    await user.tab()
    await user.tab()
    expect(runsChart).toHaveFocus()
    await user.keyboard('{End}')
    expect(await within(runsBox).findByText('Failed 1')).toBeVisible()
    await user.tab()
    await waitFor(() => expect(within(runsBox).queryByText('Failed 1')).not.toBeInTheDocument())

    await user.click(within(panel).getByRole('tab', {name: 'Logs'}))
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
      'The composer opened',
      'The cache warmed ×3',
      'The cache missed',
      'The cache missed',
      'The upload failed',
      'The engine crashed',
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
    await user.keyboard('{Enter}')
    await waitFor(() => expect(within(panel).queryByRole('region', {name: 'Log details'})).not.toBeInTheDocument())

    await user.click(within(panel).getByRole('tab', {name: 'Runs'}))
    const runs = await within(panel).findByRole('table', {name: 'Runs'})
    expect(await within(runs).findByRole('cell', {name: 'The model refused the request'})).toBeVisible()
    expect(within(runs).getByRole('columnheader', {name: 'Cost'})).toBeVisible()
    expect(within(runs).getAllByRole('cell', {name: 'opus-checkout'})).toHaveLength(2)
    expect(within(runs).getByRole('cell', {name: '$0.01'})).toBeVisible()
    expect(within(runs).getByRole('cell', {name: 'Failed'})).toBeVisible()
    expect(within(runs).getByRole('cell', {name: 'Completed'})).toBeVisible()
    expect(within(panel).getByText('2 runs')).toBeVisible()
    expect(within(panel).getByText('1 failed')).toBeVisible()
    expect(within(panel).getByText('$0.01 total')).toBeVisible()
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
