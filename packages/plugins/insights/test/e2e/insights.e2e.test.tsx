import {describe, expect} from 'vitest'
import {page, userEvent as realInput} from 'vitest/browser'
import {screen, waitFor, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {makeRpcClient} from '@conciv/client'
import {test, TestLLM} from '@conciv/backend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'

describe('the Insights tab', () => {
  const minutesAgo = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString()

  test('the user reads the overview of cost, runs and errors over a range and sees a new error arrive, then the stored logs, filters them and walks from an error log to its session and a run and back, then reads the runs with their summary and the sessions', async ({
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
        ...['script', 'other', 'fetch'].map((initiatorType) => ({
          level: 'info' as const,
          timestamp: minutesAgo(2),
          service: 'widget',
          fields: {
            action: 'page',
            kind: 'request',
            message: `${initiatorType} http://localhost:5173/src/cart.ts`,
            url: 'http://localhost:5173/src/cart.ts',
            initiatorType,
            durationMs: 12,
          },
        })),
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
    await rpc.logs.setLevel({level: 'error', scope: 'all'})
    await rpc.sessions.rename({sessionId: engine.session.id, title: 'Fix the checkout'})
    await engine.newSession()
    await renderTestApp({engine})

    await user.click(await screen.findByRole('tab', {name: 'Insights'}))
    const panel = await screen.findByRole('tabpanel', {name: 'Insights'})
    expect(await within(panel).findByRole('tab', {name: 'Overview', selected: true})).toBeVisible()
    const tile = (name: string) => within(panel).getByRole('group', {name})
    expect(await within(panel).findByText('No cost recorded in the last 24 hours.')).toBeVisible()
    expect(within(panel).getByText('No runs in the last 24 hours.')).toBeVisible()
    await user.click(within(panel).getByRole('tab', {name: 'Runs'}))
    expect(await within(panel).findByText('No runs in the last 24 hours')).toBeVisible()
    expect(within(panel).getByText('Runs appear here when the agent works in this project.')).toBeVisible()
    expect(within(panel).queryByRole('button', {name: 'Clear filters'})).not.toBeInTheDocument()
    await user.click(within(panel).getByRole('tab', {name: 'Overview'}))

    await engine.reply(TestLLM.text('Fixed'))
    await engine.session.send('Fix the checkout')
    await engine.reply(TestLLM.failAfter(new Error('The model refused the request')))
    await expect(engine.session.send('Try once more')).rejects.toThrow('The model refused the request')
    expect(await within(await within(panel).findByRole('group', {name: 'Runs'})).findByText('2')).toBeVisible()
    expect(await within(tile('Failed runs')).findByText('1')).toBeVisible()
    expect(await within(panel).findByRole('img', {name: 'Runs over time, last 24 hours'})).toBeVisible()
    expect(within(tile('Cost')).getByText('$0.00')).toBeVisible()
    expect(within(tile('Errors')).getByText('2')).toBeVisible()
    expect(within(panel).getByText('No cost recorded in the last 24 hours.')).toBeVisible()
    expect(within(panel).getByRole('img', {name: 'Errors by service, last 24 hours'})).toBeVisible()

    await rpc.logs.write({
      events: [
        {level: 'error', timestamp: minutesAgo(0), service: 'widget', fields: {message: 'Shop checkout failed'}},
      ],
    })
    await rpc.logs.query({limit: 1})
    expect(await within(tile('Errors')).findByText('3')).toBeVisible()

    const overviewFilters = within(panel).getByRole('toolbar', {name: 'Filters'})
    await user.click(within(overviewFilters).getByRole('combobox', {name: 'Time range'}))
    await user.click(await screen.findByRole('option', {name: 'Last 15 minutes'}))
    expect(await within(panel).findByText('No cost recorded in the last 15 minutes.')).toBeVisible()
    expect(within(tile('Runs')).getByText('2')).toBeVisible()
    expect(within(tile('Failed runs')).getByText('1')).toBeVisible()
    expect(within(tile('Errors')).getByText('1')).toBeVisible()
    expect(within(panel).getByRole('img', {name: 'Errors by service, last 15 minutes'})).toBeVisible()
    expect(within(panel).getByRole('img', {name: 'Runs over time, last 15 minutes'})).toBeVisible()

    await user.click(within(overviewFilters).getByRole('combobox', {name: 'Time range'}))
    await user.click(await screen.findByRole('option', {name: 'Last 24 hours'}))
    const runsChart = await within(panel).findByRole('img', {name: 'Runs over time, last 24 hours'})
    const runsBox = within(panel).getByRole('region', {name: 'Runs over time'})
    await user.tab()
    expect(within(tile('Cost')).getByRole('button')).toHaveFocus()
    await user.tab()
    await user.tab()
    await user.tab()
    expect(within(tile('Errors')).getByRole('button')).toHaveFocus()
    await user.tab()
    expect(runsChart).toHaveFocus()
    await user.keyboard('{End}')
    expect(await within(runsBox).findByText('Failed 1')).toBeVisible()
    await user.tab()
    await waitFor(() => expect(within(runsBox).queryByText('Failed 1')).not.toBeInTheDocument())
    expect(within(panel).getByRole('img', {name: 'Errors by service, last 24 hours'})).toHaveFocus()
    await user.keyboard('{End}')
    const errorsBox = within(panel).getByRole('region', {name: 'Errors by service'})
    expect(await within(errorsBox).findByText('2 errors')).toBeVisible()

    await user.click(within(panel).getByRole('tab', {name: 'Logs'}))
    expect(await within(panel).findByRole('tab', {name: 'Logs', selected: true})).toBeVisible()
    expect(await within(panel).findByText('Widget logs below error are not kept')).toBeVisible()
    const logs = await within(panel).findByRole('table', {name: 'Logs'})
    expect(await within(logs).findByRole('cell', {name: 'Shop engine answered slowly'})).toBeVisible()
    expect(within(logs).getByRole('columnheader', {name: 'Message'})).toBeVisible()
    expect(
      within(logs)
        .getAllByRole('cell', {name: /^Shop /})
        .map((cell) => cell.textContent),
    ).toEqual([
      'Shop checkout failed',
      'Shop engine answered slowly',
      'Shop composer opened',
      'Shop cache warmed ×3',
      'Shop cache missed',
      'Shop cache missed',
      'Shop upload failed',
      'Shop engine crashed',
    ])
    expect(within(logs).getByRole('cell', {name: 'loading the checkout plugin'})).toBeVisible()
    const filters = within(panel).getByRole('toolbar', {name: 'Filters'})
    expect(within(logs).queryByRole('cell', {name: 'rpc checkout.lookup'})).not.toBeInTheDocument()
    expect(within(logs).getByRole('cell', {name: 'fetch http://localhost:5173/src/cart.ts'})).toBeVisible()
    expect(within(logs).queryByRole('cell', {name: 'script http://localhost:5173/src/cart.ts'})).not.toBeInTheDocument()
    expect(within(logs).queryByRole('cell', {name: 'other http://localhost:5173/src/cart.ts'})).not.toBeInTheDocument()
    await user.click(within(filters).getByRole('switch', {name: 'Engine & dev server'}))
    expect(await within(panel).findByRole('cell', {name: 'rpc checkout.lookup'})).toBeVisible()
    expect(within(panel).getByRole('cell', {name: 'script http://localhost:5173/src/cart.ts'})).toBeVisible()
    expect(within(panel).getByRole('cell', {name: 'other http://localhost:5173/src/cart.ts'})).toBeVisible()

    expect(within(panel).getByText('Widget logs below error are not kept')).toBeVisible()
    await user.click(within(panel).getByRole('button', {name: 'Keep info logs'}))
    await waitFor(() =>
      expect(within(panel).queryByText('Widget logs below error are not kept')).not.toBeInTheDocument(),
    )

    await user.click(within(filters).getByRole('button', {name: 'Level'}))
    await user.click(await screen.findByRole('menuitemcheckbox', {name: 'Error'}))
    await user.click(screen.getByRole('menuitemcheckbox', {name: 'Fatal'}))
    expect(screen.getByRole('menuitemcheckbox', {name: 'Error', checked: true})).toBeVisible()
    await user.keyboard('{Escape}')
    expect(within(filters).getByRole('button', {name: '2 levels'})).toBeVisible()
    await waitFor(() =>
      expect(within(panel).queryByRole('cell', {name: 'Shop engine answered slowly'})).not.toBeInTheDocument(),
    )
    expect(within(panel).queryByRole('cell', {name: 'Shop composer opened'})).not.toBeInTheDocument()

    const timeRange = within(filters).getByRole('combobox', {name: 'Time range'})
    await user.click(timeRange)
    const busyLogs = within(panel).findByRole('table', {name: 'Logs', busy: true})
    await user.click(await screen.findByRole('option', {name: 'Last 7 days'}))
    expect(await busyLogs).toBeVisible()
    expect(timeRange).toHaveTextContent('Last 7 days')
    expect(await within(panel).findByRole('table', {name: 'Logs', busy: false})).toBeVisible()
    const failed = await within(panel).findByRole('cell', {name: 'Shop upload failed'})

    const failedRow = within(panel).getByRole('row', {name: /Shop upload failed/})
    await user.click(failed)
    const details = await within(panel).findByRole('dialog', {name: 'Error log'})
    await waitFor(() =>
      expect(within(details).getByRole('heading', {level: 3, name: 'Shop upload failed'})).toHaveFocus(),
    )
    expect(within(details).getByText('Service')).toBeVisible()
    expect(within(details).getByText('249ms')).toBeVisible()
    await user.click(await within(details).findByRole('button', {name: 'Fix the checkout'}))
    expect(await within(panel).findByRole('dialog', {name: 'Fix the checkout'})).toBe(details)
    await waitFor(() =>
      expect(within(details).getByRole('heading', {level: 3, name: 'Fix the checkout'})).toHaveFocus(),
    )
    expect(within(details).getByRole('button', {name: 'Back to Error log'})).toBeVisible()
    const messageHeader = page
      .getByRole('table', {name: 'Logs', exact: true})
      .getByRole('columnheader', {name: 'Message', exact: true})
    await expect.element(messageHeader).toBeInViewport({ratio: 1})
    const sessionRuns = await within(details).findByRole('table', {name: 'Runs of this session'})
    expect(within(sessionRuns).getByRole('cell', {name: 'Completed'})).toBeVisible()
    await realInput.keyboard('{Tab}{Tab}{Tab}')
    const firstSessionRun = page.getByRole('table', {name: 'Runs of this session'}).getByRole('row', {name: /Failed/})
    await expect.element(firstSessionRun).toHaveFocus()
    await expect.element(firstSessionRun).toBeInViewport({ratio: 1})
    await user.click(within(sessionRuns).getByRole('cell', {name: 'Failed'}))
    expect(await within(panel).findByRole('dialog', {name: 'Failed run'})).toBe(details)
    expect(await within(details).findByText('The model refused the request')).toBeVisible()
    await expect.element(messageHeader).toBeInViewport({ratio: 1})
    await user.click(within(details).getByRole('button', {name: 'Back to Fix the checkout'}))
    await waitFor(() =>
      expect(within(details).getByRole('heading', {level: 3, name: 'Fix the checkout'})).toHaveFocus(),
    )
    await user.click(within(details).getByRole('button', {name: 'Back to Error log'}))
    await waitFor(() =>
      expect(within(details).getByRole('heading', {level: 3, name: 'Shop upload failed'})).toHaveFocus(),
    )
    expect(within(details).queryByRole('button', {name: 'Error log'})).not.toBeInTheDocument()
    const logList = within(panel).getByRole('table', {name: 'Logs'})
    await realInput.click(within(logList).getByRole('columnheader', {name: 'Message'}))
    await waitFor(() => expect(within(panel).queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(failedRow).toHaveFocus())
    expect(failedRow).toHaveAccessibleDescription('Opens the log details')
    await user.keyboard('{Enter}')
    const reopened = await within(panel).findByRole('dialog', {name: 'Error log'})
    const reopenedTitle = within(reopened).getByRole('heading', {level: 3, name: 'Shop upload failed'})
    await waitFor(() => expect(reopenedTitle).toHaveFocus())
    const previous = within(reopened).getByRole('button', {name: 'Previous'})
    await user.click(within(reopened).getByRole('button', {name: 'Next'}))
    expect(await within(panel).findByRole('dialog', {name: 'Fatal log'})).toBe(reopened)
    expect(within(reopened).getByRole('heading', {level: 3, name: 'Shop engine crashed'})).toBeVisible()
    expect(within(reopened).getByRole('button', {name: 'Next'})).toBeDisabled()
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
    expect(failedRow.matches(':focus-visible')).toBe(true)
    await realInput.keyboard('{ArrowDown}')
    const crashedRow = within(panel).getByRole('row', {name: /Shop engine crashed/})
    expect(crashedRow).toHaveFocus()
    expect(crashedRow.matches(':focus-visible')).toBe(true)
    await user.tab({shift: true})
    expect(within(filters).getByRole('switch', {name: 'Live'})).toHaveFocus()
    await user.tab()
    expect(crashedRow).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(failedRow).toHaveFocus()
    await user.keyboard('{Enter}')
    const opened = await within(panel).findByRole('dialog', {name: 'Error log'})
    const openedTitle = within(opened).getByRole('heading', {level: 3, name: 'Shop upload failed'})
    await waitFor(() => expect(openedTitle).toHaveFocus())
    await realInput.click(within(logList).getByRole('cell', {name: 'Shop checkout failed'}))
    const switched = await within(panel).findByRole('dialog', {name: 'Error log'})
    expect(await within(switched).findByRole('heading', {level: 3, name: 'Shop checkout failed'})).toBeVisible()
    await realInput.click(within(switched).getByRole('button', {name: 'Next'}))
    expect(await within(switched).findByRole('heading', {level: 3, name: 'Shop upload failed'})).toBeVisible()
    await realInput.click(timeRange)
    await waitFor(() => expect(within(panel).queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('option', {name: 'Last hour'})).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(timeRange).toHaveFocus())
    const search = within(filters).getByRole('searchbox', {name: 'Search logs'})
    expect(within(filters).queryByRole('group')).not.toBeInTheDocument()
    await user.type(search, 'no such message{Enter}')
    expect(await within(panel).findByText('No logs match these filters')).toBeVisible()
    expect(
      within(panel).getByText(
        'Filtered by Error or Fatal, “no such message”, last 7 days, and engine & dev server shown.',
      ),
    ).toBeVisible()
    await user.click(within(panel).getByRole('button', {name: 'Clear filters'}))
    expect(await within(panel).findByRole('cell', {name: 'Shop engine answered slowly'})).toBeVisible()
    expect(search).toHaveValue('')
    expect(within(filters).getByRole('button', {name: 'Level'})).toBeVisible()
    expect(within(filters).getByRole('combobox', {name: 'Time range'})).toHaveTextContent('Last 24 hours')

    await user.click(within(panel).getByRole('tab', {name: 'Overview'}))
    await user.click(within(await within(panel).findByRole('group', {name: 'Failed runs'})).getByRole('button'))
    expect(await within(panel).findByRole('tab', {name: 'Runs', selected: true})).toBeVisible()
    const failedRuns = await within(panel).findByRole('table', {name: 'Runs'})
    expect(await within(failedRuns).findByRole('cell', {name: 'Failed'})).toBeVisible()
    expect(within(failedRuns).queryByRole('cell', {name: 'Completed'})).not.toBeInTheDocument()
    const runFilters = within(panel).getByRole('toolbar', {name: 'Filters'})
    await user.click(within(runFilters).getByRole('button', {name: '1 status'}))
    await user.click(await screen.findByRole('menuitemcheckbox', {name: 'Failed', checked: true}))
    await user.keyboard('{Escape}')

    const runs = await within(panel).findByRole('table', {name: 'Runs'})
    expect(await within(runs).findByRole('cell', {name: 'Completed'})).toBeVisible()
    expect(within(runs).getByRole('cell', {name: /The model refused the request/})).toBeVisible()
    expect(within(runs).getByRole('row', {name: /The model refused the request/})).toHaveAccessibleDescription(
      'Opens the run details',
    )
    expect(within(runs).getByRole('columnheader', {name: 'Cost'})).toBeVisible()
    expect(within(runs).getByRole('cell', {name: 'Failed'})).toBeVisible()
    expect(within(panel).getByText('2 runs shown')).toBeVisible()
    expect(within(panel).getByText('1 failed')).toBeVisible()
    expect(within(panel).getByText('$0.00 total')).toBeVisible()
    expect(within(panel).getByText(/^median /)).toBeVisible()
    expect(within(panel).getByText(/^slowest /)).toBeVisible()

    await user.click(within(panel).getByRole('tab', {name: 'Sessions'}))
    const sessions = await within(panel).findByRole('table', {name: 'Sessions'})
    expect(await within(sessions).findByRole('cell', {name: 'Fix the checkout'})).toBeVisible()
    expect(
      within(sessions)
        .getAllByRole('row')
        .map((row) => row.textContent),
    ).toEqual([
      expect.stringMatching(/^Title/),
      expect.stringMatching(/^Fix the checkout/),
      expect.stringMatching(/^Untitled session/),
    ])
    const checkoutRow = within(sessions).getByRole('row', {name: /Fix the checkout/})
    expect(checkoutRow).toHaveAccessibleDescription('Opens the session details')
    await user.click(within(sessions).getByRole('cell', {name: 'Fix the checkout'}))
    const sessionDetails = await within(panel).findByRole('dialog', {name: 'Fix the checkout'})
    await waitFor(() =>
      expect(within(sessionDetails).getByRole('heading', {level: 3, name: 'Fix the checkout'})).toHaveFocus(),
    )
    expect(within(sessionDetails).getByText('Created')).toBeVisible()
    const totals = within(sessionDetails).getByRole('region', {name: 'Totals'})
    expect(within(totals).getByText('Failed')).toBeVisible()
    expect(within(sessionDetails).getByRole('button', {name: 'Open in chat'})).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(within(panel).queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(checkoutRow).toHaveFocus())
    await user.keyboard('{Enter}')
    expect(await within(panel).findByRole('dialog', {name: 'Fix the checkout'})).toBeVisible()
  })
})
