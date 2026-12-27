import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {PANE_SESSION, SESSION_ADDRESS} from '../utils/sample-data.js'
import {paneEngine} from '../utils/sample-engines.js'
import {pressSettings} from '../utils/connection-card.js'
import {mountShell, shellEngine} from '../utils/mount-shell.js'
import {localBundle, releaseTrainSlotsPlugin} from '../utils/sample-plugins.js'
import releaseTrain from '../fixtures/plugins/release-train/plugin-experimental.js?raw'

describe('a plugin draws its own tool cards', () => {
  test('a plugin card shows open with the icon the plugin declares, a failed call draws the plugin error card, a card that throws falls back to the generic card, and the icon draws on its settings tab and leaves with the plugin', async () => {
    const user = userEvent.setup()
    const engine = paneEngine({
      bundles: [localBundle('release-train', releaseTrain, {server: true})],
      tools: {
        release_check: {run: () => ({verdict: 'ready'})},
        release_block: {
          run: () => {
            throw new Error('The release train is frozen')
          },
        },
        release_notes: {run: () => ({notes: 'Faster login'})},
      },
    })
    engine.reply(
      FakeLLM.execute('c1', 'release_check', {branch: 'main'}),
      FakeLLM.execute('c2', 'release_block', {branch: 'main'}),
      FakeLLM.execute('c3', 'release_notes', {branch: 'main'}),
      FakeLLM.text('Main is checked'),
    )
    await mountShell({engine})
    expect(await screen.findByText('Release train: on time')).toBeVisible()

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Can main ship')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    expect(await screen.findByText('Main is checked')).toBeVisible()
    const reply = screen.getByRole('article', {name: 'Reply to: Can main ship'})
    expect(await within(reply).findByText('Release card for main')).toBeVisible()
    expect(within(reply).getByText(/^Release held: .*The release train is frozen/)).toBeVisible()
    expect(within(reply).getByRole('button', {name: /Called release_notes/})).toBeVisible()

    const href = reply.querySelector('use')?.getAttribute('href') ?? ''
    expect(href).toMatch(/^#/)
    expect(document.querySelector(`symbol${href}`)).toHaveAttribute('viewBox', '0 0 16 16')
    const sprite = document.querySelector(`symbol${href}`)?.parentElement

    await pressSettings(user)
    const schedule = await screen.findByRole('tab', {name: 'Release schedule'})
    expect(schedule.querySelector('use')).toHaveAttribute('href', href)
    await user.click(screen.getByRole('tab', {name: 'Plugins'}))
    await user.click(await screen.findByRole('switch', {name: 'release-train'}))

    await expect.element(page.getByRole('tab', {name: 'Release schedule'})).not.toBeInTheDocument()
    expect(document.querySelector(`symbol${href}`)).not.toBeInTheDocument()
    expect(sprite?.isConnected).toBe(false)
  })
})

describe('a plugin fills the session header and status', () => {
  test('the header slot and the status slot show what the plugin draws', async () => {
    await mountShell({engine: shellEngine(createFakeEngine()), plugins: [releaseTrainSlotsPlugin]})

    expect(await screen.findByText('Release train: on time')).toBeVisible()
    expect(await screen.findByText('Next train at noon')).toBeVisible()
  })
})

describe('opening a tool card while the turn goes on', () => {
  test('the user opens the card of a tool with no card of its own and hides the trace while the reply waits; the trace stays hidden when the answer arrives, and shown again the card is still open', async () => {
    const user = userEvent.setup()
    const engine = paneEngine({tools: {release_window: {run: () => ({window: 'noon to two'})}}})
    const toolCall = engine.gate()
    engine.reply(FakeLLM.execute('c1', 'release_window', {branch: 'main'}))
    const answer = engine.gate()
    engine.reply(FakeLLM.text('The window is set'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'When can we ship')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    await toolCall.started
    toolCall.release()
    await answer.started
    const reply = await screen.findByRole('article', {name: 'Reply to: When can we ship'})
    expect(await within(reply).findAllByText('"noon to two"')).toHaveLength(1)
    await user.click(await within(reply).findByRole('button', {name: /Called release_window/}))
    const opened = page.elementLocator(reply).getByText('"noon to two"', {exact: true})
    await expect.element(opened).toHaveLength(2)
    await expect.element(opened.last()).toBeVisible()

    await user.click(await within(reply).findByRole('button', {name: /Hide trace/}))
    answer.release()

    expect(await screen.findByText('The window is set')).toBeVisible()
    expect(await within(reply).findByRole('button', {name: /Show trace/})).toHaveFocus()
    await expect.element(page.getByRole('list', {name: 'Execution trace'})).not.toBeInTheDocument()
    await user.click(await within(reply).findByRole('button', {name: /Show trace/}))
    expect(await within(reply).findAllByText('"noon to two"')).toHaveLength(2)
    expect((await within(reply).findAllByText('"noon to two"')).at(-1)).toBeVisible()
    const durations = await within(reply).findAllByText(/^\d+\.\ds$/)
    expect(durations.at(-1)).toBeVisible()
  })
})

describe('the agent runs a program', () => {
  test('each run shows as an exec card with its first code line and status, the logs and result of one and the error of the other', async () => {
    const user = userEvent.setup()
    const engine = paneEngine()
    engine.reply(
      FakeLLM.toolCall(
        'c1',
        'execute_typescript',
        {typescriptCode: "console.log('counting the items')\nreturn 2 + 3"},
        {success: true, result: 5, logs: ['counting the items']},
      ),
      FakeLLM.toolCall(
        'c2',
        'execute_typescript',
        {typescriptCode: "throw new Error('The cart is empty')"},
        {success: false, logs: [], error: {name: 'Error', message: 'The cart is empty'}},
      ),
      FakeLLM.text('Five items'),
    )
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Count them')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    expect(await screen.findByText('Five items')).toBeVisible()
    const reply = screen.getByRole('article', {name: 'Reply to: Count them'})
    expect(within(reply).getByText('2 execs')).toBeVisible()
    const passed = within(reply).getByRole('button', {name: /console\.log\('counting the items'\)/})
    expect(within(passed).getByRole('img', {name: 'succeeded'})).toBeVisible()
    expect(within(passed).getByText('exec')).toBeVisible()
    expect(within(passed).getByText('ok')).toBeVisible()
    const failed = within(reply).getByRole('button', {name: /throw new Error\('The cart is empty'\)/})
    expect(within(failed).getByRole('img', {name: 'failed'})).toBeVisible()
    expect(within(failed).getByText('failed')).toBeVisible()
    await expect.element(page.getByRole('group', {name: 'Output'}).getByText('counting the items')).toBeVisible()
    await expect.element(page.getByRole('group', {name: 'result.json'}).getByText('5')).toBeVisible()
    await expect.element(page.getByRole('group', {name: 'Error output'}).getByText(/The cart is empty/)).toBeVisible()
  })
})

describe('an outside agent calls a tool', () => {
  test('a panel opened while an outside call waits on its ask shows the running call, its result once allowed always with the ask and its notice gone, and later calls in the open panel too; the agent tag shows once per run of calls from one agent, and each agent gets its result', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(
      createFakeEngine({
        sessions: [{id: PANE_SESSION, title: 'New session'}],
        tools: {
          release_ship: {ask: {title: 'release_ship main', always: true}, run: () => ({shipped: true})},
          release_window: {run: () => ({window: 'noon to two'})},
        },
      }),
    )
    const outside = engine.outside({client: 'conciv-test', session: PANE_SESSION})
    const shipReply = outside.call('release_ship', {branch: 'main'})
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect((await screen.findAllByText('from conciv-test')).at(0)).toBeVisible()
    expect(screen.getByRole('img', {name: 'running'})).toBeVisible()
    expect(screen.queryByText('ok')).not.toBeInTheDocument()
    expect(await screen.findByText('conciv is asking for permission.')).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Allow always'}))
    expect(await shipReply).toMatchObject({content: [{type: 'text', text: expect.stringContaining('shipped')}]})
    await expect.element(page.getByRole('list', {name: 'Permission requests'})).not.toBeInTheDocument()
    expect(screen.queryByText('conciv is asking for permission.')).not.toBeInTheDocument()
    expect(await screen.findByText('ok')).toBeVisible()
    expect(screen.getByText('from conciv-test')).toBeVisible()
    const windowReply = await outside.call('release_window', {branch: 'main'})
    expect(windowReply).toMatchObject({content: [{type: 'text', text: expect.stringContaining('noon to two')}]})
    const windowCall = await screen.findByRole('button', {name: /external_release_window/})
    expect(await within(windowCall).findByText('ok')).toBeVisible()
    expect(screen.getAllByText('ok')).toHaveLength(2)
    const codexReply = await engine.outside({client: 'codex', session: PANE_SESSION}).call('release_window', {})
    expect(codexReply).toMatchObject({content: [{type: 'text', text: expect.stringContaining('noon to two')}]})
    expect(await screen.findByText('from codex')).toBeVisible()
    await expect.element(page.getByText('ok', {exact: true}).nth(2)).toBeVisible()
    expect(screen.getByText('from conciv-test')).toBeVisible()
    expect(screen.queryByRole('article', {name: /^You:/})).not.toBeInTheDocument()
  })

  test("a connected agent's chip says what it is; while that agent's outside call runs the chip works, its hover card shows the call's whole turn as the chat draws it, the person's own agent still answers, and the chip's Stop stops only that call, which then reads cancelled, before the × comes back", async () => {
    const user = userEvent.setup()
    const engine = paneEngine({
      handlers: {
        meta: {
          hubAgents: async function* (_input, call) {
            yield {installs: [], connections: [{harnessId: 'claude', name: 'Claude'}]}
            await new Promise((resolve) => call.signal?.addEventListener('abort', resolve))
          },
        },
      },
    })
    await mountShell({engine, initialEntries: [SESSION_ADDRESS]})
    const agents = await screen.findByRole('group', {name: 'Connected agents'})
    await user.hover(await within(agents).findByText('Claude'))
    const idle = await screen.findByRole('group', {name: 'Claude'})
    expect(await within(idle).findByText('Claude can work in this tab from outside conciv')).toBeVisible()
    expect(await within(agents).findByRole('button', {name: 'Disconnect Claude'})).toBeVisible()
    const shipReply = engine.outside({client: 'claude', session: PANE_SESSION}).call('release_ship', {branch: 'main'})
    const stop = await within(agents).findByRole('button', {name: 'Stop Claude'})
    expect(await within(agents).findByRole('button', {name: 'Disconnect Claude'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Send message'})).toBeVisible()
    const reply = engine.gate()
    engine.reply(FakeLLM.text('Your own agent still answers'))
    await user.type(screen.getByRole('textbox', {name: 'Message the conciv agent'}), 'Is the release on track?')
    await user.keyboard('{Enter}')
    await reply.started
    expect(await within(agents).findByRole('button', {name: 'Stop Claude'})).toBeVisible()
    await reply.release()
    await expect.element(page.getByText('Your own agent still answers')).toBeVisible()
    ;(await within(agents).findByRole('button', {name: 'Claude'})).focus()
    const working = await screen.findByRole('group', {name: 'Claude'})
    expect(await within(working).findByRole('button', {name: /external_release_ship/})).toBeVisible()
    expect(await within(working).findByText('Called release_ship')).toBeVisible()
    expect((await within(working).findAllByRole('img', {name: 'running'}))[0]).toBeVisible()
    await user.click(stop)
    expect(await shipReply).toMatchObject({isError: true, content: [{type: 'text', text: 'the run was stopped'}]})
    expect(await within(agents).findByRole('button', {name: 'Disconnect Claude'})).toBeVisible()
    expect((await screen.findAllByRole('img', {name: 'cancelled'}))[0]).toBeVisible()
  })
})

describe('the agent opens a file in the editor', () => {
  test('the open card names the file and line and says it opened, and the editor gets the file at that line', async () => {
    const user = userEvent.setup()
    const opened: unknown[] = []
    const engine = paneEngine({
      tools: {
        open: {
          run: (input) => {
            opened.push(input)
            return {opened: true}
          },
        },
      },
    })
    engine.reply(FakeLLM.execute('c1', 'open', {file: 'src/app.ts', line: 12}), FakeLLM.text('It is open'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Show me the app file')
    await user.click(screen.getByRole('button', {name: 'Send message'}))

    expect(await screen.findByText('It is open')).toBeVisible()
    const reply = screen.getByRole('article', {name: 'Reply to: Show me the app file'})
    expect(within(reply).getByText('open')).toBeVisible()
    expect(within(reply).getByText('src/app.ts:12')).toBeVisible()
    expect(within(reply).getByText('Opened in your editor.')).toBeVisible()
    expect(opened).toEqual([{file: 'src/app.ts', line: 12}])
  })
})
