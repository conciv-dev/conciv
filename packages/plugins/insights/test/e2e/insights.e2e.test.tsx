import {describe, expect} from 'vitest'
import {page, userEvent as realInput} from 'vitest/browser'
import {screen, waitFor, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {makeRpcClient} from '@conciv/client'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'

describe('the Insights tab', () => {
  const minutesAgo = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString()

  test('the user reads the overview of cost, runs and errors over a range, sees a new error arrive and opens the errors of a service from its bar, then the stored logs, filters and tails them and walks from an error log to its session and a run and back, opens the logs and runs from the tiles, reads the runs with their summary and opens a session in chat', async ({
    createEngine,
  }) => {
    const user = userEvent.setup()
    await page.viewport(480, 900)
    const second = Math.floor((Date.now() - 6 * 60_000) / 1_000) * 1_000
    const inSecond = (offset: number): string => new Date(second + offset).toISOString()
    const engine = await createEngine({logLevel: 'info', plugins: ['@conciv/plugin-insights']})
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const checkout = engine.session.id
    await rpc.logs.write({
      events: [
        {
          level: 'info',
          timestamp: minutesAgo(9),
          service: 'conciv-engine',
          fields: {message: '{"msg":"loading the checkout plugin","id":"insights"}'},
        },
        {level: 'info', timestamp: inSecond(-5_000), service: 'widget', fields: {message: 'Shop cache missed'}},
        {level: 'info', timestamp: inSecond(100), service: 'widget', fields: {message: 'Shop cache warmed'}},
        {level: 'info', timestamp: inSecond(200), service: 'widget', fields: {message: 'Shop cache missed'}},
        {level: 'info', timestamp: inSecond(300), service: 'widget', fields: {message: 'Shop cache warmed'}},
        {level: 'info', timestamp: inSecond(500), service: 'widget', fields: {message: 'Shop cache warmed'}},
        {
          level: 'info',
          timestamp: minutesAgo(4),
          service: 'engine',
          fields: {message: 'rpc checkout.lookup', rpc: {method: 'checkout.lookup'}},
        },
        {level: 'info', timestamp: minutesAgo(3), service: 'widget', fields: {message: 'Shop composer opened'}},
        {
          level: 'error',
          timestamp: minutesAgo(20),
          service: 'widget',
          fields: {
            message: 'Shop upload failed',
            file: 'cart.png',
            attempt: 2,
            durationMs: 248.60000002384186,
            sessionId: checkout,
          },
        },
        {level: 'fatal', timestamp: minutesAgo(50), service: 'engine', fields: {message: 'Shop engine crashed'}},
        {level: 'warn', timestamp: minutesAgo(1), service: 'widget', fields: {message: 'Shop engine answered slowly'}},
      ],
    })
    await rpc.settings.set({scope: 'global', namespace: 'conciv', key: 'logLevel', value: 'error'})
    await rpc.sessions.rename({sessionId: engine.session.id, title: 'Fix the checkout'})
    const untitled = await engine.newSession()
    await renderTestApp({engine, initialEntries: [`/panel/${untitled.id}?open=true`]})

    await user.click(await screen.findByRole('tab', {name: 'Insights'}))
    const panel = await screen.findByRole('tabpanel', {name: 'Insights'})
    expect(await within(panel).findByRole('tab', {name: 'Overview', selected: true})).toBeVisible()
    const tile = async (name: string) => within(panel).findByRole('group', {name})
    expect(await within(panel).findByText('No cost recorded in the last 24 hours.')).toBeVisible()
    expect(await within(panel).findByText('No runs in the last 24 hours.')).toBeVisible()
    await user.click(await within(panel).findByRole('tab', {name: 'Runs'}))
    expect(await within(panel).findByText('No runs in the last 24 hours')).toBeVisible()
    expect(await within(panel).findByText('Runs appear here when the agent works in this project.')).toBeVisible()
    expect(await within(panel).findByRole('button', {name: 'Clear filters'})).not.toBeInTheDocument()
    await user.click(await within(panel).findByRole('tab', {name: 'Overview'}))

    await engine.reply(TestLLM.text('Fixed'))
    await engine.session.send('Fix the checkout')
    await engine.reply(TestLLM.failAfter(new Error('The model refused the request')))
    await expect(engine.session.send('Try once more')).rejects.toThrow('The model refused the request')
    expect(await within(await within(panel).findByRole('group', {name: 'Runs'})).findByText('2')).toBeVisible()
    expect(await within(panel).findByRole('img', {name: 'Runs over time, last 24 hours'})).toBeVisible()

    await rpc.logs.write({
      events: [
        {level: 'error', timestamp: minutesAgo(0), service: 'widget', fields: {message: 'Shop checkout failed'}},
      ],
    })
    expect(await within(await tile('Errors')).findByText('3')).toBeVisible()

    const overviewFilters = await within(panel).findByRole('toolbar', {name: 'Filters'})
    await user.click(await within(overviewFilters).findByRole('combobox', {name: 'Time range'}))
    await user.click(await screen.findByRole('option', {name: 'Last 15 minutes'}))
    expect(await within(panel).findByText('No cost recorded in the last 15 minutes.')).toBeVisible()
    expect(await within(await tile('Errors')).findByText('1')).toBeVisible()
    expect(await within(panel).findByRole('img', {name: 'Errors by service, last 15 minutes'})).toBeVisible()

    await user.click(await within(overviewFilters).findByRole('combobox', {name: 'Time range'}))
    await user.click(await screen.findByRole('option', {name: 'Last 24 hours'}))
    const runsChart = await within(panel).findByRole('img', {name: 'Runs over time, last 24 hours'})
    const runsBox = await within(panel).findByRole('region', {name: 'Runs over time'})
    await user.tab()
    expect(await within(await tile('Cost')).findByRole('button')).toHaveFocus()
    await user.tab()
    await user.tab()
    await user.tab()
    expect(await within(await tile('Errors')).findByRole('button')).toHaveFocus()
    await user.tab()
    expect(runsChart).toHaveFocus()
    await user.keyboard('{End}')
    expect(await within(runsBox).findByText('Failed 1')).toBeVisible()
    await user.tab()
    await waitFor(() => expect(within(runsBox).queryByText('Failed 1')).not.toBeInTheDocument())
    expect(await within(panel).findByRole('img', {name: 'Errors by service, last 24 hours'})).toHaveFocus()
    await user.keyboard('{End}')
    const errorsBox = await within(panel).findByRole('region', {name: 'Errors by service'})
    expect(await within(errorsBox).findByText('2 errors')).toBeVisible()
    await user.keyboard('{Enter}')
    expect(await within(panel).findByRole('tab', {name: 'Logs', selected: true})).toBeVisible()
    const filters = await within(panel).findByRole('toolbar', {name: 'Filters'})
    expect(await within(panel).findByRole('cell', {name: 'Shop checkout failed'})).toBeVisible()
    expect(await within(panel).findByRole('cell', {name: 'Shop engine crashed'})).not.toBeInTheDocument()
    await user.click(await within(filters).findByRole('button', {name: 'Service: widget'}))
    expect(await within(panel).findByRole('cell', {name: 'Shop engine crashed'})).toBeVisible()
    await user.click(await within(filters).findByRole('button', {name: '2 levels'}))
    await user.click(await screen.findByRole('menuitemcheckbox', {name: 'Error', checked: true}))
    await user.click(screen.getByRole('menuitemcheckbox', {name: 'Fatal', checked: true}))
    await user.keyboard('{Escape}')
    expect(await within(panel).findByText('Logs below error are not kept')).toBeVisible()
    const logs = await within(panel).findByRole('table', {name: 'Logs'})
    expect(await within(logs).findByRole('cell', {name: 'Shop engine answered slowly'})).toBeVisible()
    expect(await within(logs).findByRole('columnheader', {name: 'Message'})).toBeVisible()
    expect(await within(logs).findByRole('cell', {name: 'Shop cache warmed (3 times)'})).toBeVisible()
    expect(await within(logs).findByRole('cell', {name: 'loading the checkout plugin'})).toBeVisible()
    await user.click(await within(filters).findByRole('switch', {name: 'Engine & dev server'}))
    expect(await within(panel).findByRole('cell', {name: 'rpc checkout.lookup'})).toBeVisible()
    await user.click(await within(panel).findByRole('button', {name: 'Keep info logs'}))
    await waitFor(() => expect(within(panel).queryByText('Logs below error are not kept')).not.toBeInTheDocument())
    const live = await within(filters).findByRole('switch', {name: 'Live'})
    await user.click(live)
    expect(live).toBeChecked()
    await rpc.logs.write({
      events: [{level: 'info', timestamp: minutesAgo(0), service: 'widget', fields: {message: 'Shop live tail'}}],
    })
    expect(await within(panel).findByRole('cell', {name: 'Shop live tail'})).toBeVisible()
    await user.click(live)
    expect(live).not.toBeChecked()

    await user.click(await within(filters).findByRole('button', {name: 'Level'}))
    await user.click(await screen.findByRole('menuitemcheckbox', {name: 'Error'}))
    await user.click(screen.getByRole('menuitemcheckbox', {name: 'Fatal'}))
    await user.keyboard('{Escape}')
    expect(await within(filters).findByRole('button', {name: '2 levels'})).toBeVisible()

    const timeRange = await within(filters).findByRole('combobox', {name: 'Time range'})
    await user.click(timeRange)
    const busyLogs = within(panel).findByRole('table', {name: 'Logs', busy: true})
    await user.click(await screen.findByRole('option', {name: 'Last 7 days'}))
    expect(await busyLogs).toBeVisible()
    expect(timeRange).toHaveTextContent('Last 7 days')
    expect(await within(panel).findByRole('table', {name: 'Logs', busy: false})).toBeVisible()
    const failed = await within(panel).findByRole('cell', {name: 'Shop upload failed'})

    const failedRow = await within(panel).findByRole('row', {name: /Shop upload failed/})
    await user.click(failed)
    const details = await within(panel).findByRole('dialog', {name: 'Error log'})
    await waitFor(() =>
      expect(within(details).getByRole('heading', {level: 3, name: 'Shop upload failed'})).toHaveFocus(),
    )
    expect(await within(details).findByText('Service')).toBeVisible()
    expect(await within(details).findByText('249ms')).toBeVisible()
    await user.click(await within(details).findByRole('button', {name: 'Fix the checkout'}))
    expect(await within(panel).findByRole('dialog', {name: 'Fix the checkout'})).toBe(details)
    await waitFor(() =>
      expect(within(details).getByRole('heading', {level: 3, name: 'Fix the checkout'})).toHaveFocus(),
    )
    expect(await within(details).findByRole('button', {name: 'Back to Error log'})).toBeVisible()
    const sessionRuns = await within(details).findByRole('table', {name: 'Runs of this session'})
    expect(await within(sessionRuns).findByRole('cell', {name: 'Completed'})).toBeVisible()
    await realInput.keyboard('{Tab}{Tab}{Tab}')
    const firstSessionRun = page.getByRole('table', {name: 'Runs of this session'}).getByRole('row', {name: /Failed/})
    await expect.element(firstSessionRun).toHaveFocus()
    await user.click(await within(sessionRuns).findByRole('cell', {name: 'Failed'}))
    expect(await within(panel).findByRole('dialog', {name: 'Failed run'})).toBe(details)
    expect(await within(details).findByText('The model refused the request')).toBeVisible()
    await user.click(await within(details).findByRole('button', {name: 'Back to Fix the checkout'}))
    await waitFor(() =>
      expect(within(details).getByRole('heading', {level: 3, name: 'Fix the checkout'})).toHaveFocus(),
    )
    await user.click(await within(details).findByRole('button', {name: 'Back to Error log'}))
    await waitFor(() =>
      expect(within(details).getByRole('heading', {level: 3, name: 'Shop upload failed'})).toHaveFocus(),
    )
    expect(await within(details).findByRole('button', {name: 'Error log'})).not.toBeInTheDocument()
    const logList = page.getByRole('table', {name: 'Logs', exact: true})
    await realInput.click(logList.getByRole('columnheader', {name: 'Message'}))
    await waitFor(() => expect(within(panel).queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(failedRow).toHaveFocus())
    expect(failedRow).toHaveAccessibleDescription('Opens the log details')
    await user.keyboard('{Enter}')
    const reopened = await within(panel).findByRole('dialog', {name: 'Error log'})
    const reopenedTitle = await within(reopened).findByRole('heading', {level: 3, name: 'Shop upload failed'})
    await waitFor(() => expect(reopenedTitle).toHaveFocus())
    const previous = await within(reopened).findByRole('button', {name: 'Previous'})
    await user.click(await within(reopened).findByRole('button', {name: 'Next'}))
    expect(await within(panel).findByRole('dialog', {name: 'Fatal log'})).toBe(reopened)
    expect(await within(reopened).findByRole('heading', {level: 3, name: 'Shop engine crashed'})).toBeVisible()
    expect(await within(reopened).findByRole('button', {name: 'Next'})).toBeDisabled()
    expect(previous).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await within(panel).findByRole('dialog', {name: 'Error log'})).toBe(reopened)
    expect(previous).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(await within(panel).findByRole('dialog', {name: 'Fatal log'})).toBe(reopened)
    await user.keyboard('{ArrowUp}')
    expect(await within(panel).findByRole('dialog', {name: 'Error log'})).toBe(reopened)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(within(panel).queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(failedRow).toHaveFocus())
    await realInput.keyboard('{ArrowDown}')
    const crashedRow = await within(panel).findByRole('row', {name: /Shop engine crashed/})
    expect(crashedRow).toHaveFocus()
    await user.tab({shift: true})
    expect(await within(filters).findByRole('switch', {name: 'Live'})).toHaveFocus()
    await user.tab()
    expect(crashedRow).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(failedRow).toHaveFocus()
    await user.keyboard('{Enter}')
    const opened = await within(panel).findByRole('dialog', {name: 'Error log'})
    const openedTitle = await within(opened).findByRole('heading', {level: 3, name: 'Shop upload failed'})
    await waitFor(() => expect(openedTitle).toHaveFocus())
    await realInput.click(logList.getByRole('cell', {name: 'Shop checkout failed'}))
    const switched = await within(panel).findByRole('dialog', {name: 'Error log'})
    expect(await within(switched).findByRole('heading', {level: 3, name: 'Shop checkout failed'})).toBeVisible()
    await realInput.click(await within(switched).findByRole('button', {name: 'Next'}))
    expect(await within(switched).findByRole('heading', {level: 3, name: 'Shop upload failed'})).toBeVisible()
    await realInput.click(timeRange)
    await waitFor(() => expect(within(panel).queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('option', {name: 'Last hour'})).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(timeRange).toHaveFocus())
    const search = await within(filters).findByRole('searchbox', {name: 'Search logs'})
    await user.type(search, 'no such message{Enter}')
    expect(await within(panel).findByText('No logs match these filters')).toBeVisible()
    expect(
      await within(panel).findByText(
        'Filtered by Error or Fatal, “no such message”, last 7 days, and engine & dev server shown.',
      ),
    ).toBeVisible()
    await user.click(await within(panel).findByRole('button', {name: 'Clear filters'}))
    expect(await within(panel).findByRole('cell', {name: 'Shop engine answered slowly'})).toBeVisible()
    expect(search).toHaveValue('')
    expect(await within(filters).findByRole('button', {name: 'Level'})).toBeVisible()
    expect(await within(filters).findByRole('combobox', {name: 'Time range'})).toHaveTextContent('Last 24 hours')

    await user.click(await within(panel).findByRole('tab', {name: 'Overview'}))
    await user.click(await within(await within(panel).findByRole('group', {name: 'Errors'})).findByRole('button'))
    expect(await within(panel).findByRole('tab', {name: 'Logs', selected: true})).toBeVisible()
    expect(await within(panel).findByRole('button', {name: '2 levels'})).toBeVisible()
    await user.click(await within(panel).findByRole('tab', {name: 'Overview'}))
    await user.click(await within(await within(panel).findByRole('group', {name: 'Cost'})).findByRole('button'))
    expect(await within(panel).findByRole('tab', {name: 'Runs', selected: true})).toBeVisible()
    expect(await within(panel).findByRole('button', {name: 'Status'})).toBeVisible()
    await user.click(await within(panel).findByRole('tab', {name: 'Overview'}))
    await user.click(await within(await within(panel).findByRole('group', {name: 'Runs'})).findByRole('button'))
    expect(await within(panel).findByRole('tab', {name: 'Runs', selected: true})).toBeVisible()
    expect(await within(panel).findByRole('button', {name: 'Status'})).toBeVisible()
    await user.click(await within(panel).findByRole('tab', {name: 'Overview'}))
    await user.click(await within(await within(panel).findByRole('group', {name: 'Failed runs'})).findByRole('button'))
    expect(await within(panel).findByRole('tab', {name: 'Runs', selected: true})).toBeVisible()
    const failedRuns = await within(panel).findByRole('table', {name: 'Runs'})
    expect(await within(failedRuns).findByRole('cell', {name: 'Failed'})).toBeVisible()
    expect(await within(failedRuns).findByRole('cell', {name: 'Completed'})).not.toBeInTheDocument()
    const runFilters = await within(panel).findByRole('toolbar', {name: 'Filters'})
    await user.click(await within(runFilters).findByRole('button', {name: '1 status'}))
    await user.click(await screen.findByRole('menuitemcheckbox', {name: 'Failed', checked: true}))
    await user.keyboard('{Escape}')

    expect(await within(panel).findByText('2 runs shown')).toBeVisible()
    expect(await within(panel).findByText('1 failed')).toBeVisible()
    expect(await within(panel).findByText('$0.00 total')).toBeVisible()
    expect(await within(panel).findByText(/^median /)).toBeVisible()
    expect(await within(panel).findByText(/^slowest /)).toBeVisible()

    await user.click(await within(panel).findByRole('tab', {name: 'Sessions'}))
    const sessions = await within(panel).findByRole('table', {name: 'Sessions'})
    expect(await within(sessions).findByRole('cell', {name: 'Fix the checkout'})).toBeVisible()
    expect((await within(sessions).findAllByRole('row')).map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^Title/),
      expect.stringMatching(/^Fix the checkout/),
      expect.stringMatching(/^Untitled session/),
    ])
    await user.click(await within(sessions).findByRole('cell', {name: 'Fix the checkout'}))
    const sessionDetails = await within(panel).findByRole('dialog', {name: 'Fix the checkout'})
    await waitFor(() =>
      expect(within(sessionDetails).getByRole('heading', {level: 3, name: 'Fix the checkout'})).toHaveFocus(),
    )
    expect(await within(sessionDetails).findByText('Created')).toBeVisible()
    const totals = await within(sessionDetails).findByRole('region', {name: 'Totals'})
    expect(await within(totals).findByText('Failed')).toBeVisible()
    await user.click(await within(sessionDetails).findByRole('button', {name: 'Open in chat'}))
    expect(await screen.findByText('Fixed')).toBeVisible()
  })
})
