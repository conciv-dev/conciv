import {describe, expect, test, it} from 'vitest'
import {For, Show, lazy, type Component} from 'solid-js'
import {Panel, Plugin, QueryPreset} from '@conciv/frontend-plugin-api'
import {createMemoryHistory} from '@tanstack/solid-router'
import {z} from 'zod'
import {page, userEvent as browserUserEvent, userEvent as browserInput} from 'vitest/browser'
import {screen, within} from '@solidjs/testing-library'
import userEvent, {type UserEvent} from '@testing-library/user-event'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {SessionId} from '@conciv/types/chat-types'
import {mountShell, shellEngine} from '../utils/mount-shell.js'
import {boardEngine} from '../utils/sample-engines.js'
import {seededSessionWithCalls} from '../utils/sample-data.js'

describe('the panel size', () => {
  test('the user resizes the panel from the keyboard, and a drag below the floor closes it', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine()})

    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 680}})).toBeVisible()
    await user.click(panel)
    await user.tab()
    const heightHandle = screen.getByRole('separator', {name: 'Resize chat height'})
    expect(heightHandle).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 656}})).toBeVisible()
    await user.keyboard('{ArrowDown>20/}')
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 400}})).toBeVisible()

    await user.tab()
    const widthHandle = screen.getByRole('separator', {name: 'Resize chat width', value: {now: 500}})
    expect(widthHandle).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 524}})).toBeVisible()
    await user.keyboard('{ArrowRight>5/}')
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 448}})).toBeVisible()

    await user.pointer([
      {keys: '[MouseLeft>]', target: heightHandle, coords: {clientX: 900, clientY: 100}},
      {coords: {clientX: 900, clientY: 700}},
      {keys: '[/MouseLeft]'},
    ])
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(panel).not.toBeVisible()
    await expect.element(screen.getByRole('button', {name: 'Open conciv chat'})).toHaveFocus()
  })

  test('the panel opens at the height and width the user left it', async () => {
    localStorage.setItem('conciv-modal-height', '500')
    localStorage.setItem('conciv-modal-width', '600')
    await mountShell({engine: shellEngine()})

    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 500}})).toBeVisible()
    expect(screen.getByRole('separator', {name: 'Resize chat width', value: {now: 600}})).toBeVisible()
  })
})

describe('the launcher corner sets where the panel grows', () => {
  test.each([
    {corner: 'the host top left corner', seed: {storage: {}}, grow: '{ArrowUp}'},
    {
      corner: 'the bottom left corner the user left it in, over the host top left corner',
      seed: {storage: {'conciv-fab-position': 'bottom-left'}},
      grow: '{ArrowDown}',
    },
  ])('a launcher in $corner opens a panel that grows from that corner', async ({seed, grow}) => {
    const user = userEvent.setup()
    Object.entries(seed.storage).forEach(([key, value]) => localStorage.setItem(key, value))
    await mountShell({engine: shellEngine(), settings: {modal: {position: 'top-left'}}})

    await user.click(await screen.findByRole('dialog', {name: 'conciv chat agent'}))
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat height', value: {now: 680}})).toHaveFocus()
    await user.keyboard(grow)
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 656}})).toBeVisible()
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 524}})).toBeVisible()
  })

  test('Shift and an arrow on the launcher send it to that corner', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), initialEntries: ['/']})

    const launcher = await screen.findByRole('button', {name: 'Open conciv chat'})
    await user.tab()
    expect(launcher).toHaveFocus()
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    await user.keyboard('{Enter}')
    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})

    await user.click(panel)
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat height', value: {now: 680}})).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 656}})).toBeVisible()
  })
})

describe('Escape keeps its place', () => {
  test('Escape on settings goes back to the chat with focus on Settings', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine()})

    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await user.click(screen.getByRole('link', {name: 'Settings'}))
    const general = await screen.findByRole('tab', {name: 'General', selected: true})
    await user.click(general)
    expect(general).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    const settings = screen.getByRole('link', {name: 'Settings'})
    await expect.element(settings).toHaveFocus()
    expect(screen.queryByRole('tablist', {name: 'Settings sections'})).not.toBeInTheDocument()
  })
})

describe('a toolbar tooltip', () => {
  test('a composer toolbar button shows its TooltipGroup label on hover and on Tab focus, and the label goes away when the member closes while the docked chat stays', async () => {
    await mountShell({engine: shellEngine(), settings: {surface: 'dock'}, initialEntries: ['/panel/latest']})

    const attach = await screen.findByRole('button', {name: 'Add an attachment'})
    await browserUserEvent.hover(attach)
    await expect.element(page.getByRole('tooltip', {name: 'Add an attachment'})).toBeVisible()
    await browserUserEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()

    await browserUserEvent.unhover(attach)
    await browserUserEvent.click(screen.getByRole('textbox', {name: 'Message the conciv agent'}))
    await browserUserEvent.tab()
    expect(attach).toHaveFocus()
    await expect.element(page.getByRole('tooltip', {name: 'Add an attachment'})).toBeVisible()
    await browserUserEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument()
    expect(attach).toHaveFocus()
  })
})

describe('notices', () => {
  test('at most three notices stand at once, an error reads as an alert, a dismissed one makes room, and an action runs', async () => {
    const user = userEvent.setup()
    await mountShell({engine: boardEngine()})

    await user.click(await screen.findByRole('tab', {name: 'Board'}))
    const board = await screen.findByRole('tabpanel', {name: 'Board'})
    await user.click(within(board).getByRole('button', {name: 'Raise four notices'}))

    expect(await screen.findByText('Build started')).toBeVisible()
    expect(screen.getByText('Watching the src folder')).toBeVisible()
    expect(screen.getByText('Lint passed')).toBeVisible()
    const failure = await screen.findByRole('alert', {name: 'Deploy failed'})
    expect(within(failure).getByText('Deploy failed')).toBeVisible()
    expect(screen.queryByText('Tests queued')).not.toBeInTheDocument()

    await user.click(within(failure).getByRole('button', {name: 'Dismiss'}))
    expect(await screen.findByText('Tests queued')).toBeVisible()
    expect(screen.queryByText('Deploy failed')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', {name: 'Run tests now'}))
    expect(await within(board).findByText('Tests started')).toBeVisible()
  })
})

describe('phone width', () => {
  test('the panel opens as a sheet with no resize handles and no launcher, and closing brings the launcher back', async () => {
    await page.viewport(375, 800)
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), initialEntries: ['/']})

    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    expect(panel).toBeVisible()
    expect(screen.queryByRole('separator', {name: 'Resize chat height'})).not.toBeInTheDocument()
    expect(screen.queryByRole('separator', {name: 'Resize chat width'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: 'Minimize conciv chat'})).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', {name: 'Close chat'}))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(panel).not.toBeVisible()
  })

  test('a plugin view is a status bar tab that keeps what the user typed, and its drawer goes back to where it opened', async () => {
    await page.viewport(375, 800)
    const user = userEvent.setup()
    await mountShell({engine: boardEngine()})

    await user.click(await screen.findByRole('tab', {name: 'Board'}))
    const board = await screen.findByRole('tabpanel', {name: 'Board'})
    await user.type(within(board).getByRole('textbox', {name: 'Board note'}), 'Ship on Friday')
    await user.click(screen.getByRole('tab', {name: 'Chat'}))
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await user.click(screen.getByRole('tab', {name: 'Board'}))
    expect(await screen.findByRole('textbox', {name: 'Board note'})).toHaveValue('Ship on Friday')

    const details = screen.getByRole('button', {name: 'Open details'})
    await user.click(details)
    expect(await screen.findByText('The board details')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Go back'}))
    await expect.element(page.getByText('The board details', {exact: true})).not.toBeInTheDocument()
    await expect.element(details).toHaveFocus()
  })
})

describe('tucking the launcher away', () => {
  test('the user drags the launcher past the left edge into a tab, and the tab brings it back with focus', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), initialEntries: ['/']})

    const launcher = await screen.findByRole('button', {name: 'Open conciv chat'})
    await browserUserEvent.pointer([
      {target: launcher, keys: '[MouseLeft>]'},
      {coords: {x: -40, y: 400}},
      {keys: '[/MouseLeft]'},
    ])
    const tab = await screen.findByRole('button', {name: 'Show conciv launcher'})
    expect(tab).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Open conciv chat'})).not.toBeInTheDocument()

    await user.click(tab)
    const restored = await screen.findByRole('button', {name: 'Open conciv chat'})
    await expect.element(restored).toHaveFocus()
    expect(screen.queryByRole('button', {name: 'Show conciv launcher'})).not.toBeInTheDocument()
  })
})

describe('a link to a past harness session', () => {
  test('the address of the harness session id opens that session under its conciv id with its saved thread', async () => {
    const engine = shellEngine(
      createFakeEngine({
        sessions: [
          {id: 'ses_release', title: 'Plan the release'},
          {
            id: 'ses_past-1',
            title: 'Fix the login form',
            messages: [{id: 'm1', role: 'user', parts: [{type: 'text', content: 'why does login fail'}]}],
          },
        ],
        handlers: {
          sessions: {resolve: ({id}) => ({sessionId: SessionId.parse(id === 'past-1' ? 'ses_past-1' : id)})},
        },
      }),
    )
    await mountShell({engine, initialEntries: ['/panel/past-1?open=true']})

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByText('why does login fail')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Plan the release, session options'})).not.toBeInTheDocument()
  })
})

describe('opening the chat at a message or tool call', () => {
  function targetEngine(codeRun?: number) {
    return shellEngine(
      createFakeEngine({
        sessions: [
          seededSessionWithCalls(
            Array.from({length: 150}, (_, offset) => offset + 1),
            150,
            codeRun,
          ),
        ],
        handlers: {
          sessions: {resolve: ({id}) => ({sessionId: SessionId.parse(id === 'past-seeded' ? 'ses_seeded' : id)})},
        },
      }),
    )
  }

  test.for([
    {via: 'its session id', address: '/panel/ses_seeded/at/seeded-question-12?open=true'},
    {via: 'an old session id that resolves to it', address: '/panel/past-seeded/at/seeded-question-12?open=true'},
  ])(
    'a link to the tall last turn of a long session keeps that turn in view once its rows settle with the replies above it drawn, a link through $via to an early message pages back to that message and marks it, a link to a tool call opens and marks that card, and leaving the link clears the mark',
    async ({address}) => {
      await page.viewport(1280, 500)
      const history = createMemoryHistory({
        initialEntries: ['/panel/ses_seeded/at/seeded-answer-150/seeded-call-150?open=true'],
      })
      await mountShell({engine: targetEngine(), history})

      const lastReply = page.getByRole('article', {name: 'Reply to: seeded exchange 150'})
      await expect.element(lastReply).toHaveAttribute('aria-current', 'location')
      await expect.element(lastReply.getByText(/note 40 for exchange 150/)).toBeInTheDocument()
      const closingLine = lastReply.getByText('closing line of exchange 150')
      await expect.element(closingLine).toBeInTheDocument()
      await expect.element(closingLine).not.toBeInViewport()
      const landedCall = lastReply
        .getByRole('listitem')
        .filter({has: page.getByRole('button', {name: /Called read_notes/})})
      await expect.element(landedCall).toHaveAttribute('aria-current', 'location')
      await expect.element(landedCall).toBeInViewport()
      const replyAbove = page.getByRole('article', {name: 'Reply to: seeded exchange 149'})
      await expect.element(replyAbove.getByText('seeded answer 149')).toBeInTheDocument()

      history.push(address)
      const asked = page.getByRole('article', {name: 'You: seeded exchange 12'})
      await expect.element(asked).toBeInViewport()
      await expect.element(asked).toHaveAttribute('aria-current', 'location')

      history.push('/panel/ses_seeded/at/seeded-answer-12/seeded-call-12?open=true')
      const reply = page.getByRole('article', {name: 'Reply to: seeded exchange 12'})
      await expect.element(reply).toHaveAttribute('aria-current', 'location')
      await expect.element(asked).not.toHaveAttribute('aria-current')
      const call = reply.getByRole('listitem').filter({has: page.getByRole('button', {name: /Called read_notes/})})
      await expect.element(call).toHaveAttribute('aria-current', 'location')
      await expect.element(call.getByText('notes for exchange 12')).toBeVisible()

      history.push('/panel/ses_seeded?open=true')
      await expect.element(reply).not.toHaveAttribute('aria-current')
      await expect.element(reply.getByRole('button', {name: /Show trace/})).toBeVisible()
      await expect.element(call).not.toBeInTheDocument()
    },
  )

  test('a plugin tab keeps its filter in the address, so the address alone opens it filtered, a preset names the plugin that offers it, Back undoes a change, its pages keep the filter and come back as left, a page with a run id comes back with it and Back leaves it, Back walks them, a request it opens itself closes with Back while one opened from the address closes in place, and its Go to opens the chat at a tool call', async () => {
    await page.viewport(1280, 500)
    const user = userEvent.setup()
    const Requests = z.object({
      status: z.enum(['all', 'failed']).default('all').catch('all'),
      request: z.string().optional().catch(undefined),
    })
    const ledger = Plugin.define({
      setup(ctx) {
        const filter = ctx.router.search('requests', Requests)
        const section = ctx.router.pages('requests', () => ['recent', 'slowest', 'runs/$runId'])
        ctx.add(QueryPreset, {name: 'Failed requests', state: {status: 'failed'}})
        ctx.add(Panel, {
          id: 'requests',
          region: 'pane',
          list: () => [{id: 'requests', title: 'Requests', pinned: true}],
          render: (props) => (
            <>
              <p>Showing {filter.value().status} requests</p>
              <p>On the {section.value()} page</p>
              <Show when={section.params('runs/$runId')}>{(run) => <p>Showing run {run().runId}</p>}</Show>
              <button type="button" onClick={() => filter.set({request: 'r3'}, {mark: 'request'})}>
                Open request r3
              </button>
              <Show when={filter.value().request}>
                {(request) => (
                  <>
                    <p>
                      Request {request()}, {filter.marked('request') ? 'opened here' : 'opened elsewhere'}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        filter.marked('request') ? ctx.router.back() : filter.set({request: undefined}, {replace: true})
                      }
                    >
                      Close the request
                    </button>
                  </>
                )}
              </Show>
              <button type="button" onClick={() => section.set('slowest')}>
                Slowest requests
              </button>
              <button type="button" onClick={() => section.set('runs/$runId', {runId: 'r7'})}>
                Run r7
              </button>
              <button type="button" onClick={() => filter.set({status: 'all'})}>
                All requests
              </button>
              <For each={ctx.list(QueryPreset)}>
                {(preset) => (
                  <button type="button" onClick={() => filter.set(Requests.parse(preset.state))}>
                    {preset.name} from {preset.plugin}
                  </button>
                )}
              </For>
              <button
                type="button"
                onClick={() =>
                  ctx.router.navigate({
                    to: 'message',
                    session: {server: props.session.server.id, id: props.session.id},
                    messageId: 'seeded-answer-12',
                    toolCallId: 'seeded-run-12',
                  })
                }
              >
                Go to the call
              </button>
            </>
          ),
        })
      },
    })
    const history = createMemoryHistory({initialEntries: ['/panel/ses_seeded/ledger:requests?open=true&status=failed']})
    await mountShell({engine: targetEngine(12), plugins: [{id: 'ledger', plugin: ledger}], history})

    const requests = page.getByRole('tabpanel', {name: 'Requests'})
    await expect.element(requests.getByText('Showing failed requests')).toBeVisible()
    await user.click(requests.getByRole('button', {name: 'All requests'}).element())
    await expect.element(requests.getByText('Showing all requests')).toBeVisible()
    expect(history.location.search).toBe('?open=true')
    await user.click(requests.getByRole('button', {name: 'Failed requests from ledger'}).element())
    await expect.element(requests.getByText('Showing failed requests')).toBeVisible()
    expect(Object.fromEntries(new URLSearchParams(history.location.search))).toEqual({open: 'true', status: 'failed'})
    history.back()
    await expect.element(requests.getByText('Showing all requests')).toBeVisible()
    await expect.element(requests.getByText('On the recent page')).toBeVisible()

    await user.click(requests.getByRole('button', {name: 'Open request r3'}).element())
    await expect.element(requests.getByText('Request r3, opened here')).toBeVisible()
    await user.click(requests.getByRole('button', {name: 'Close the request'}).element())
    await expect.element(requests.getByText(/^Request r3/)).not.toBeInTheDocument()
    expect(history.location.search).toBe('?open=true')
    history.forward()
    await expect.element(requests.getByText('Request r3, opened here')).toBeVisible()
    history.back()
    await expect.element(requests.getByText(/^Request r3/)).not.toBeInTheDocument()
    history.push('/panel/ses_seeded/ledger:requests?open=true&request=r3')
    await expect.element(requests.getByText('Request r3, opened elsewhere')).toBeVisible()
    await user.click(requests.getByRole('button', {name: 'Close the request'}).element())
    await expect.element(requests.getByText(/^Request r3/)).not.toBeInTheDocument()
    expect(history.location.search).toBe('?open=true')
    history.back()
    await expect.element(requests.getByText('Showing all requests')).toBeVisible()

    await user.click(requests.getByRole('button', {name: 'Failed requests from ledger'}).element())
    await user.click(requests.getByRole('button', {name: 'Slowest requests'}).element())
    await expect.element(requests.getByText('On the slowest page')).toBeVisible()
    await expect.element(requests.getByText('Showing failed requests')).toBeVisible()
    expect(decodeURIComponent(history.location.pathname)).toBe('/panel/ses_seeded/ledger:requests/slowest')
    await user.click(page.getByRole('tab', {name: 'Chat'}).element())
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await user.click(page.getByRole('tab', {name: 'Requests'}).element())
    await expect.element(requests.getByText('On the slowest page')).toBeVisible()
    await expect.element(requests.getByText('Showing failed requests')).toBeVisible()
    history.back()
    await expect.element(requests.getByText('On the recent page')).toBeVisible()
    await expect.element(requests.getByText('Showing failed requests')).toBeVisible()

    await user.click(requests.getByRole('button', {name: 'Run r7'}).element())
    await expect.element(requests.getByText('Showing run r7')).toBeVisible()
    expect(decodeURIComponent(history.location.pathname)).toBe('/panel/ses_seeded/ledger:requests/runs/r7')
    await user.click(page.getByRole('tab', {name: 'Chat'}).element())
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await user.click(page.getByRole('tab', {name: 'Requests'}).element())
    await expect.element(requests.getByText('Showing run r7')).toBeVisible()
    expect(decodeURIComponent(history.location.pathname)).toBe('/panel/ses_seeded/ledger:requests/runs/r7')
    history.back()
    await expect.element(requests.getByText('On the recent page')).toBeVisible()
    await expect.element(requests.getByText('Showing run r7')).not.toBeInTheDocument()

    await user.click(requests.getByRole('button', {name: 'Go to the call'}).element())
    const reply = page.getByRole('article', {name: 'Reply to: seeded exchange 12'})
    await expect.element(reply).toHaveAttribute('aria-current', 'location')
    const codeRun = reply
      .getByRole('listitem')
      .filter({has: page.getByRole('button', {name: /checked the requests of exchange 12/})})
    await expect.element(codeRun).toHaveAttribute('aria-current', 'location')
    const notesCall = reply.getByRole('listitem').filter({has: page.getByRole('button', {name: /Called read_notes/})})
    await expect.element(notesCall).not.toHaveAttribute('aria-current')
  })

  test('a link to a message no longer in the chat says so and shows the end of the session', async () => {
    await page.viewport(1280, 500)
    await mountShell({engine: targetEngine(), initialEntries: ['/panel/ses_seeded/at/seeded-question-gone?open=true']})

    expect(await screen.findByText('This spot is no longer in the chat')).toBeVisible()
    await expect.element(page.getByRole('article', {name: 'Reply to: seeded exchange 150'})).toBeInViewport()
  })
})

describe('opening and closing the panel', () => {
  test('the user opens the panel from the launcher, Tab stays inside it, and the user closes it every way the shell offers', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), initialEntries: ['/']})

    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    const opened = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    expect(opened).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Minimize conciv chat'}))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(opened).not.toBeVisible()

    await expect.element(screen.getByRole('button', {name: 'Open conciv chat'})).toHaveFocus()
    await browserUserEvent.keyboard('{ControlOrMeta>}.{/ControlOrMeta}')
    const toggled = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    expect(toggled).toBeVisible()
    await expect.element(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    await browserUserEvent.keyboard('{ControlOrMeta>}.{/ControlOrMeta}')
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(toggled).not.toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    await user.click(await screen.findByRole('button', {name: 'New session, session options'}))
    expect(await screen.findByRole('dialog', {name: 'Session options'})).toBeVisible()
    await expect.element(await screen.findByRole('button', {name: 'Session: New session'})).toHaveFocus()
    await user.keyboard('{Escape}')
    const layered = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    expect(layered).toBeVisible()
    await expect.element(page.getByRole('dialog', {name: 'Session options', exact: true})).not.toBeInTheDocument()
    await expect.element(screen.getByRole('button', {name: 'New session, session options'})).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(layered).not.toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    const closable = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    await user.click(closable)
    await user.tab()
    const heightHandle = screen.getByRole('separator', {name: 'Resize chat height'})
    expect(heightHandle).toHaveFocus()
    await user.tab({shift: true})
    expect(screen.getByRole('tab', {name: 'Chat', selected: true})).toHaveFocus()
    await user.tab()
    expect(heightHandle).toHaveFocus()
    await user.click(await screen.findByRole('button', {name: 'Close chat'}))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(closable).not.toBeVisible()
  })
})

describe('where the app opens', () => {
  it.each(['/?open=true', '/panel/latest?open=true'])('the address %s opens the newest session', async (address) => {
    const engine = shellEngine(createFakeEngine({sessions: [{id: 'ses_release', title: 'Plan the release'}]}))
    await mountShell({engine, initialEntries: [address]})

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Plan the release, session options'})).toBeVisible()
  })

  test('the address of a session this engine never saw opens that session empty, not the newest one, and a rebind to another engine waits for its token and leaves for that engine’s session', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine({sessions: [{id: 'ses_release', title: 'Plan the release'}]}))
    const second = shellEngine(
      createFakeEngine({
        token: 'second-token',
        sessions: [{id: 'ses_second', title: 'Work on the second engine'}, {id: 'ses_second_fresh'}],
      }),
    )
    const asked = Promise.withResolvers<void>()
    const secondToken = Promise.withResolvers<string>()
    await mountShell({
      engine,
      rebinds: [second],
      engineToken: () => {
        asked.resolve()
        return secondToken.promise
      },
      initialEntries: ['/panel/ses_shared-by-a-teammate?open=true'],
    })

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'New session, session options'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Plan the release, session options'})).not.toBeInTheDocument()

    const work: Promise<unknown>[] = []
    window.dispatchEvent(
      new CustomEvent('conciv:rebind', {
        detail: {apiBase: second.apiBase, waitUntil: (promise: Promise<unknown>) => work.push(promise)},
      }),
    )
    const rebinding = Promise.all(work)
    expect(await Promise.race([rebinding.then(() => 'rebound'), asked.promise.then(() => 'asked for a token')])).toBe(
      'asked for a token',
    )
    secondToken.resolve('second-token')
    await rebinding
    await user.click(await screen.findByRole('button', {name: 'Work on the second engine, session options'}))
    await user.click(await screen.findByRole('button', {name: 'Session: Work on the second engine'}))
    await expect.element(page.getByRole('option', {name: /^Work on the second engine, /})).toBeVisible()
    expect(page.getByRole('option', {name: /^New session, /}).elements()).toHaveLength(1)
  })
})

describe('a page that docks the chat', () => {
  test('the docked chat opens on load with no close control', async () => {
    await mountShell({engine: shellEngine(), settings: {surface: 'dock'}, initialEntries: ['/panel/latest']})

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Close chat'})).not.toBeInTheDocument()
  })
})

describe('the engine asks for a restart or an update', () => {
  const STALE =
    'Engine is running outdated code: the server code on disk is newer than the running engine. Restart the dev server.'

  test('an engine running code older than the disk asks the user to restart the dev server', async () => {
    const engine = shellEngine()
    engine.stale({
      stale: true,
      changed: ['src/app.ts'],
      tracked: ['src/app.ts'],
      bootedAt: 0,
      fingerprint: 'disk-1',
    })
    await mountShell({engine})

    expect(await screen.findByText(STALE)).toBeVisible()
    expect(screen.queryByText(/but the conciv engine is older/)).not.toBeInTheDocument()
  })

  test('an engine older than the widget asks the user to update the conciv packages', async () => {
    const engine = shellEngine()
    engine.version('0.0.1')
    await mountShell({engine})

    expect(await screen.findByText(/but the conciv engine is older\. Update your @conciv packages/)).toBeVisible()
    expect(screen.queryByText(STALE)).not.toBeInTheDocument()
  })
})

describe('logging in', () => {
  test('a browser with no token logs in with the code the dev server prints, is told when the engine revokes it with the composer locked and focus on Log in, and logging in again gives the composer its focus back', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine({loggedIn: false}))
    await mountShell({engine, initialEntries: ['/']})

    await user.click(await screen.findByRole('button', {name: 'Unauthorized. Authorize conciv'}))
    const dialog = await screen.findByRole('dialog', {name: 'Authorize conciv'})
    expect(dialog).toBeVisible()

    await user.click(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard('000000')
    expect(await within(dialog).findByText("That code didn't match. Check your terminal and try again.")).toBeVisible()
    await user.click(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard('000000')
    expect(await within(dialog).findByText("That code didn't match. Check your terminal and try again.")).toBeVisible()
    await user.click(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard('000000')
    expect(await within(dialog).findByText("That code didn't match. Check your terminal and try again.")).toBeVisible()
    await user.click(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard('000000')
    expect(await within(dialog).findByText("That code didn't match. Check your terminal and try again.")).toBeVisible()
    await user.click(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard('000000')
    expect(await within(dialog).findByText("That code didn't match. Check your terminal and try again.")).toBeVisible()
    await user.click(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard('000000')
    expect(
      await within(dialog).findByText('That code expired. Send a new code and use the one your terminal prints.'),
    ).toBeVisible()

    await user.click(within(dialog).getByRole('button', {name: 'Send a new code'}))
    expect(await within(dialog).findByText('A new code was printed in your terminal.')).toBeVisible()
    const code = engine.loginCode()
    await user.click(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard(code)

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Minimize conciv chat'})).toBeVisible()
    expect(screen.queryByRole('dialog', {name: 'Authorize conciv'})).not.toBeInTheDocument()
    await expect.element(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    engine.revokeBrowsers()
    expect(await screen.findByText('This browser is no longer authorized to use conciv.')).toBeVisible()
    expect(screen.getByRole('button', {name: 'This browser is no longer authorized to use conciv.'})).toBeDisabled()
    const logIn = screen.getByRole('button', {name: 'Log in'})
    expect(logIn).toBeVisible()
    await expect.element(logIn).toHaveFocus()
    const lockedComposer = screen.getByRole('textbox', {name: 'Message the conciv agent'})
    await user.type(lockedComposer, 'Ship it')
    expect(lockedComposer).toHaveTextContent('')
    expect(screen.queryByText('Ship it')).not.toBeInTheDocument()

    await user.click(logIn)
    const again = await screen.findByRole('dialog', {name: 'Authorize conciv'})
    await user.click(within(again).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard(engine.loginCode())
    await expect.element(screen.getByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    expect(screen.queryByRole('button', {name: 'Log in'})).not.toBeInTheDocument()
  })
})

describe('a plugin tab, its dialogs and its overlay', () => {
  test('a lazy plugin tab shows the shell loader until its chunk loads and a failed chunk crashes it, a plugin tab that crashes says so and comes back on Retry, while the page plugin the config turns off stays off in the engine and the page', async () => {
    const user = userEvent.setup()
    const engine = boardEngine({crash: true})
    const shelfChunk = Promise.withResolvers<{default: Component}>()
    const brokenChunk = Promise.withResolvers<{default: Component}>()
    const Shelf = lazy(() => shelfChunk.promise)
    const Broken = lazy(() => brokenChunk.promise)
    const shelf = Plugin.define({
      setup(ctx) {
        ctx.add(Panel, {
          id: 'shelf',
          region: 'pane',
          list: () => [{id: 'shelf', title: 'Shelf', pinned: true}],
          render: () => <Shelf />,
        })
        ctx.add(Panel, {
          id: 'broken',
          region: 'pane',
          list: () => [{id: 'broken', title: 'Broken', pinned: true}],
          render: () => <Broken />,
        })
      },
    })
    await mountShell({engine, plugins: [{id: 'shelf', plugin: shelf}]})

    await user.click(await screen.findByRole('tab', {name: 'Shelf'}))
    const shelfPanel = screen.getByRole('tabpanel', {name: 'Shelf'})
    expect(await within(shelfPanel).findByRole('progressbar')).toBeVisible()
    shelfChunk.resolve({default: () => <p>Three books</p>})
    expect(await within(shelfPanel).findByText('Three books')).toBeVisible()
    expect(within(shelfPanel).queryByRole('progressbar')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', {name: 'Broken'}))
    expect(await within(screen.getByRole('tabpanel', {name: 'Broken'})).findByRole('progressbar')).toBeVisible()
    brokenChunk.reject(new Error('the Broken chunk did not load'))
    expect(await screen.findByText('The shelf plugin crashed')).toBeVisible()

    await user.click(await screen.findByRole('tab', {name: 'Desk'}))
    expect(await screen.findByText('The shell-board plugin crashed')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Retry'}))
    await expect
      .element(
        page.getByRole('tabpanel', {name: 'Desk', exact: true}).getByRole('button', {name: 'Publish', exact: true}),
      )
      .toBeVisible()
    const found = await engine.outside().discover(['page_click'])
    expect(found).toMatchObject({content: [{type: 'text', text: expect.stringContaining('Unknown tool')}]})
    await user.keyboard('{Alt>}')
    expect(page.getByText('Inspecting · click to open source · Esc to exit', {exact: true}).query()).toBeNull()
    await user.keyboard('{/Alt}')
  })

  it.each([
    {
      opens: 'Publish',
      dialog: 'Publish the notes?',
      answer: async (user: UserEvent, dialog: HTMLElement) => {
        await user.click(within(dialog).getByRole('button', {name: 'Publish now'}))
      },
      shown: 'Publish confirmed: true',
    },
    {
      opens: 'Save',
      dialog: 'Notes saved',
      answer: async (user: UserEvent, dialog: HTMLElement) => {
        await user.click(within(dialog).getByRole('button', {name: 'OK'}))
      },
      shown: 'The save notice was closed',
    },
    {
      opens: 'Rename',
      dialog: 'Name the notes',
      answer: async (user: UserEvent, dialog: HTMLElement) => {
        expect(within(dialog).getByRole('button', {name: 'Submit'})).toBeDisabled()
        const name = within(dialog).getByRole('textbox', {name: 'Name the notes'})
        await expect.element(name).toHaveFocus()
        await user.type(name, 'Launch plan')
        await user.click(within(dialog).getByRole('button', {name: 'Submit'}))
      },
      shown: 'Named Launch plan',
    },
    {
      opens: 'Colour',
      dialog: 'Pick a colour',
      answer: async (user: UserEvent, dialog: HTMLElement) => {
        await user.type(within(dialog).getByRole('textbox', {name: 'Pick a colour'}), 'tl')
        await expect
          .element(page.elementLocator(dialog).getByRole('option', {name: 'Crimson', exact: true}))
          .not.toBeInTheDocument()
        expect(await within(dialog).findByRole('option', {name: 'Teal'})).toBeVisible()
        await user.click(within(dialog).getByRole('option', {name: 'Teal'}))
      },
      shown: 'Picked teal',
    },
  ])(
    'the plugin button $opens opens the $dialog dialog and the tab gets its answer',
    async ({opens, dialog, answer, shown}) => {
      const user = userEvent.setup()
      await mountShell({engine: boardEngine()})
      await user.click(await screen.findByRole('tab', {name: 'Desk'}))
      const desk = await screen.findByRole('tabpanel', {name: 'Desk'})

      await user.click(within(desk).getByRole('button', {name: opens}))
      await answer(user, await screen.findByRole('dialog', {name: dialog}))
      expect(await within(desk).findByText(shown)).toBeVisible()
    },
  )

  test('a plugin overlay hides the panel until the user closes it', async () => {
    const user = userEvent.setup()
    await mountShell({engine: boardEngine()})
    await user.click(await screen.findByRole('tab', {name: 'Desk'}))
    const desk = await screen.findByRole('tabpanel', {name: 'Desk'})

    await user.click(within(desk).getByRole('button', {name: 'Cover the page'}))
    const uncover = await screen.findByRole('button', {name: 'Uncover the page'})
    expect(screen.queryByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()
    await user.click(uncover)
    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
  })
})

describe('a plugin opens local files from a reply', () => {
  test('a path the plugin knows is a link that opens on a click and on Enter, and a path it says is missing stays plain', async () => {
    const user = userEvent.setup()
    const engine = boardEngine()
    engine.reply(FakeLLM.text('Read `src/board.ts`, then `src/desk.ts`. The old `src/gone.ts` is gone.'))
    await mountShell({engine})

    await user.type(await screen.findByRole('textbox', {name: 'Message the conciv agent'}), 'Where are the files')
    await user.click(screen.getByRole('button', {name: 'Send message'}))
    const reply = await screen.findByRole('article', {name: 'Reply to: Where are the files'})
    const board = await within(reply).findByRole('link', {name: 'src/board.ts'})
    expect(within(reply).getByText('src/gone.ts')).toBeVisible()
    expect(within(reply).queryByRole('link', {name: 'src/gone.ts'})).not.toBeInTheDocument()

    await browserInput.click(board)
    expect(await screen.findByText('Opened src/board.ts')).toBeVisible()

    const desk = within(reply).getByRole('link', {name: 'src/desk.ts'})
    await browserInput.tab()
    expect(desk).toHaveFocus()
    await browserInput.keyboard('{Enter}')
    expect(await screen.findByText('Opened src/desk.ts')).toBeVisible()
  })
})
