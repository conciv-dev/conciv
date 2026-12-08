import {describe, expect, test, it} from 'vitest'
import {lazy, type Component} from 'solid-js'
import {Panel, Plugin} from '@conciv/frontend-plugin-api'
import {page, userEvent as browserUserEvent, userEvent as browserInput} from 'vitest/browser'
import {cleanup, render, screen, within} from '@solidjs/testing-library'
import {createMemoryHistory} from '@tanstack/solid-router'
import userEvent, {type UserEvent} from '@testing-library/user-event'
import {createFakeEngine, FakeLLM} from '@internal/test-utils'
import {SessionId} from '@conciv/types/chat-types'
import {memoryDrafts, mountShell, shellEngine} from '../utils/mount-shell.js'
import {PLACED_SIZE as SIZE, returningUser} from '../utils/returning-user.js'
import {browserTabsOnceAnyShown, browserTabsOnceCounted} from '../utils/engine-client.js'
import {createORPCClient} from '@orpc/client'
import type {EngineClient} from '@conciv/client'
import {BrowserTabId, type HistoryCommand} from '@conciv/protocol/schema/browser-tab'
import {boardEngine} from '../utils/sample-engines.js'
import {
  BOTTOM_LEFT,
  PANEL,
  SETTINGS,
  boxOn,
  button,
  centreOn,
  dragTo,
  edgesOn,
  expectNoNotice,
  letGo,
  pointAway,
  pressAndMove,
  reload,
} from '../utils/launcher-place.js'

describe('the panel size', () => {
  test('the user resizes the panel from the keyboard, and a resize stops at the minimum and the panel stays open', async () => {
    const user = userEvent.setup()
    await mountShell({engine: returningUser(SIZE)})

    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 600}})).toBeVisible()
    await user.click(panel)
    await user.tab()
    const widthHandle = screen.getByRole('separator', {name: 'Resize chat width', value: {now: 500}})
    expect(widthHandle).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 524}})).toBeVisible()
    await user.keyboard('{ArrowRight>8/}')
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 360}})).toBeVisible()

    await user.tab()
    const heightHandle = screen.getByRole('separator', {name: 'Resize chat height'})
    expect(heightHandle).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 576}})).toBeVisible()
    await user.keyboard('{ArrowDown>20/}')
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 360}})).toBeVisible()

    await dragTo(heightHandle, {x: 900, y: 780})
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 360}})).toBeVisible()
    const x = edgesOn(panel).left - 3
    const {y} = centreOn(widthHandle)
    await browserUserEvent.pointer([{coords: {x, y}, keys: '[MouseLeft>]'}, {coords: {x: x - 40, y}}])
    await expect.poll(() => boxOn(panel).width).toBe(400)
    await browserUserEvent.pointer([{coords: {x: x - 100, y}}])
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 460}})).toBeVisible()
    await browserUserEvent.keyboard('{Escape}')
    await expect.element(panel).toBeVisible()
    await letGo()
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 360}})).toBeVisible()
  })

  test('the panel opens at the height and width the user left it, and dragging its free corner changes both', async () => {
    await mountShell({engine: returningUser({'panel-size': {width: 600, height: 500}})})

    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 500}})).toBeVisible()
    expect(screen.getByRole('separator', {name: 'Resize chat width', value: {now: 600}})).toBeVisible()
    await browserUserEvent.pointer([
      {target: screen.getByLabelText('Resize chat corner'), keys: '[MouseLeft>]'},
      {coords: {x: 600, y: 60}},
      {keys: '[/MouseLeft]'},
    ])
    await expect
      .element(page.getByRole('separator', {name: 'Resize chat height'}))
      .not.toHaveAttribute('aria-valuenow', '500')
    await expect
      .element(page.getByRole('separator', {name: 'Resize chat width'}))
      .not.toHaveAttribute('aria-valuenow', '600')
  })
})

describe('the launcher corner sets where the panel grows', () => {
  test.each([
    {corner: 'the host top left corner', preferences: SIZE, grow: '{ArrowDown}'},
    {
      corner: 'the bottom left corner the user left it in, over the host top left corner',
      preferences: {...SIZE, 'launcher-spot': BOTTOM_LEFT},
      grow: '{ArrowUp}',
    },
  ])('a launcher in $corner opens a panel that grows from that corner', async ({preferences, grow}) => {
    const user = userEvent.setup()
    await mountShell({engine: returningUser(preferences), settings: {modal: {position: 'top-left'}}})

    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 600}})).toBeVisible()
    await user.click(await screen.findByRole('dialog', {name: 'conciv chat agent'}))
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 524}})).toBeVisible()
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat height', value: {now: 600}})).toHaveFocus()
    await user.keyboard(grow)
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 624}})).toBeVisible()
  })

  test('a saved place of the old shape or a broken one mounts the launcher at its default corner with no error, Shift and an arrow on the launcher send it to that corner where the panel grows from, a release near a corner pins it there and a window resize keeps it in that corner, a release mid-screen stays where it was dropped, an arrow alone nudges it, Escape mid-drag puts it back, and the reset puts it back at its default', async () => {
    await page.viewport(1280, 800)
    const user = userEvent.setup()
    await mountShell({
      engine: returningUser({...SIZE, 'launcher-spot': {triggerCorner: 'top-left'}}),
      initialEntries: ['/'],
      settings: SETTINGS,
    })
    await expect
      .poll(async () => edgesOn(await screen.findByRole('button', {name: 'Open conciv chat'})))
      .toMatchObject({right: 1264, bottom: 784})
    expectNoNotice()

    cleanup()
    await mountShell({
      engine: returningUser({...SIZE, 'launcher-spot': 'garbage'}),
      initialEntries: ['/'],
      settings: SETTINGS,
    })
    const launcher = await screen.findByRole('button', {name: 'Open conciv chat'})
    await expect.poll(() => edgesOn(launcher)).toMatchObject({right: 1264, bottom: 784})
    expectNoNotice()

    render(() => <p style={{position: 'fixed', left: '1100px', top: '735px'}}>The host page text</p>)
    const start = centreOn(launcher)
    await dragTo(launcher, {x: start.x - 100, y: start.y})
    expect(screen.queryByRole('dialog', PANEL)).not.toBeInTheDocument()
    expect(document.getSelection()?.toString()).toBe('')

    await user.tab()
    expect(launcher).toHaveFocus()
    await user.keyboard('{Shift>}{ArrowDown}{ArrowRight}{/Shift}')
    await user.keyboard('{Enter}')
    const shortPanel = await screen.findByRole('dialog', PANEL)
    await page.viewport(1280, 560)
    await expect.poll(() => boxOn(shortPanel)).toEqual({left: 704, top: 16, width: 500, height: 528})
    await pointAway()
    await expect.poll(() => boxOn(button('Minimize conciv chat')).top).toBe(492)
    expect(edgesOn(shortPanel).right).toBeLessThan(edgesOn(button('Minimize conciv chat')).left)
    await browserUserEvent.click(button('Minimize conciv chat'))
    await expect.element(shortPanel).not.toBeVisible()
    await page.viewport(1280, 800)
    await user.click(button('Open conciv chat'))
    await expect.poll(() => boxOn(shortPanel).height).toBe(600)
    await user.click(button('Minimize conciv chat'))
    await expect.element(shortPanel).not.toBeVisible()

    expect(launcher).toHaveFocus()
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    await user.keyboard('{Enter}')
    const panel = await screen.findByRole('dialog', PANEL)
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 600}})).toBeVisible()
    await user.click(panel)
    await user.tab()
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat height', value: {now: 600}})).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(await screen.findByRole('separator', {name: 'Resize chat height', value: {now: 576}})).toBeVisible()
    await user.click(button('Minimize conciv chat'))
    await expect.element(panel).not.toBeVisible()

    await dragTo(button('Open conciv chat'), {x: 640, y: 400}, {x: 1220, y: 60})
    await pointAway()
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({right: 1264, top: 16})
    await page.viewport(1000, 600)
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({right: 984, top: 16})
    await page.viewport(1280, 800)
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({right: 1264, top: 16})

    await dragTo(button('Open conciv chat'), {x: 600, y: 300}, {x: 600, y: 300})
    await pointAway()
    await expect.poll(() => centreOn(button('Open conciv chat'))).toEqual({x: 600, y: 300})
    await reload(['/'])
    await expect
      .poll(async () => centreOn(await screen.findByRole('button', {name: 'Open conciv chat'})))
      .toEqual({x: 600, y: 300})

    await user.tab()
    expect(button('Open conciv chat')).toHaveFocus()
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({left: 16, top: 16})
    await user.keyboard('{ArrowRight}')
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({left: 32, top: 16})

    await pressAndMove(button('Open conciv chat'), {x: 640, y: 400})
    await expect.poll(() => centreOn(button('Open conciv chat'))).toEqual({x: 640, y: 398})
    await browserUserEvent.keyboard('{Escape}')
    await letGo()
    await pointAway()
    await expect.poll(() => edgesOn(button('Open conciv chat'))).toMatchObject({left: 32, top: 16})
    expect(screen.queryByRole('dialog', PANEL)).not.toBeInTheDocument()

    await user.click(button('Open conciv chat'))
    await user.click(await screen.findByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('tab', {name: 'Advanced'}))
    await user.click(await screen.findByRole('button', {name: 'Reset position and size'}))
    expect(await screen.findByText('Position and size reset')).toBeVisible()
    await expect.poll(() => edgesOn(button('Minimize conciv chat'))).toMatchObject({right: 1264, bottom: 784})
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toBeVisible()
  })
})

describe('settings inside the session', () => {
  test('a Shift-click on the board tab leaves the chat on screen, settings keep the session header and the session tabs with the view they were opened from selected, Tab reaches it and Enter on it returns to that view, the pressed Settings button or Escape return to the board, and settings a plugin opens from the board return to the board too', async () => {
    const user = userEvent.setup()
    await mountShell({engine: boardEngine()})
    expect(await screen.findByRole('link', {name: 'Settings', current: false})).toBeVisible()
    await browserInput.keyboard('{Shift>}')
    await browserInput.click(await screen.findByRole('tab', {name: 'Board'}))
    await browserInput.keyboard('{/Shift}')
    await user.click(screen.getByRole('link', {name: 'Settings'}))
    expect(await screen.findByRole('tab', {name: 'General', selected: true})).toBeVisible()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()

    await user.click(await screen.findByRole('tab', {name: 'Board'}))
    await user.click(screen.getByRole('link', {name: 'Settings'}))
    const general = await screen.findByRole('tab', {name: 'General', selected: true})
    const views = screen.getByRole('tablist', {name: 'Session views'})
    expect(views).toBeVisible()
    expect(within(views).getByRole('tab', {name: 'Board'})).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', {name: 'Session options'})).toBeVisible()
    expect(screen.getByRole('link', {name: 'Settings', current: 'page'})).toBeVisible()
    await user.click(screen.getByRole('switch', {name: 'All projects'}))
    await user.click(screen.getByRole('switch', {name: 'All projects'}))
    await user.click(general)
    await user.keyboard('{Tab>10/}')
    expect(within(views).getByRole('tab', {name: 'Board', selected: true})).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('link', {name: 'Settings', current: false})).toBeVisible()
    expect(within(views).getByRole('tab', {name: 'Board', selected: true})).toBeVisible()
    await user.click(screen.getByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('tab', {name: 'Shortcuts'}))
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('tab', {name: 'Board', selected: true})).toBeVisible()
    await user.click(screen.getByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('tab', {name: 'Plugins'}))
    await user.click(screen.getByRole('link', {name: 'Settings', current: 'page'}))
    expect(await screen.findByRole('link', {name: 'Settings', current: false})).toBeVisible()
    const board = await screen.findByRole('tabpanel', {name: 'Board'})
    expect(within(views).getByRole('tab', {name: 'Board', selected: true})).toBeVisible()

    await user.click(within(board).getByRole('button', {name: 'Open the deploy targets'}))
    expect(await screen.findByText('Ship to staging first')).toBeVisible()
    await user.click(screen.getByRole('link', {name: 'Settings', current: 'page'}))
    expect(await screen.findByRole('tabpanel', {name: 'Board'})).toBeVisible()
  })
})

describe('a toolbar tooltip', () => {
  test('a composer toolbar button shows its TooltipGroup label on hover and on Tab focus, and the label goes away when the member closes while the docked chat stays', async () => {
    await mountShell({engine: shellEngine(), settings: {surface: 'dock'}, initialEntries: ['/panel']})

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
  test('the three newest notices show and older ones wait behind them, an error reads as an alert, a dismissed one brings the next back, and an action runs', async () => {
    const user = userEvent.setup()
    await mountShell({engine: boardEngine()})

    await user.click(await screen.findByRole('tab', {name: 'Board'}))
    const board = await screen.findByRole('tabpanel', {name: 'Board'})
    await user.click(within(board).getByRole('button', {name: 'Raise four notices'}))

    await expect.element(page.getByText('Tests queued', {exact: true})).toBeVisible()
    await expect.element(page.getByText('Lint passed', {exact: true})).toBeVisible()
    const failure = await screen.findByRole('alert', {name: 'Deploy failed'})
    await expect.element(within(failure).getByText('Deploy failed')).toBeVisible()
    await expect.element(page.getByText('Build started', {exact: true})).not.toBeVisible()

    await user.click(within(failure).getByRole('button', {name: 'Dismiss'}))
    await expect.element(page.getByText('Build started', {exact: true})).toBeVisible()
    await expect.element(page.getByText('Watching the src folder', {exact: true})).toBeVisible()
    await expect.element(page.getByText('Deploy failed', {exact: true})).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', {name: 'Run tests now'}))
    expect(await within(board).findByText('Tests started')).toBeVisible()
  })
})

describe('phone width', () => {
  test('the panel opens as a bottom sheet the grabber resizes from the keyboard, the launcher pinned to a top corner floats over its bottom, and the launcher dragged past an edge docks into a tab that opens the panel, which a wide window shows as the left drawer and a phone width as the sheet again, kept inside a window shorter than its minimum', async () => {
    await page.viewport(375, 800)
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), initialEntries: ['/']})

    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    expect(panel).toBeVisible()
    expect(await screen.findByRole('separator', {name: 'Resize chat sheet', value: {now: 560}})).toBeVisible()
    expect(screen.queryByRole('separator', {name: 'Resize chat height'})).not.toBeInTheDocument()
    expect(screen.queryByRole('separator', {name: 'Resize chat width'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: 'Panel position'})).not.toBeInTheDocument()
    button('Minimize conciv chat').focus()
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    await expect.poll(() => edgesOn(button('Minimize conciv chat'))).toMatchObject({bottom: 784})
    await user.click(panel)
    await user.tab()
    expect(screen.getByRole('separator', {name: 'Resize chat sheet'})).toHaveFocus()
    await user.keyboard('{ArrowUp}')
    expect(await screen.findByRole('separator', {name: 'Resize chat sheet', value: {now: 576}})).toBeVisible()
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(await screen.findByRole('separator', {name: 'Resize chat sheet', value: {now: 512}})).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Close chat'}))
    const launcher = await screen.findByRole('button', {name: 'Open conciv chat'})
    await expect.element(panel).not.toBeVisible()
    await dragTo(launcher, {x: -40, y: 400})
    await user.click(await screen.findByRole('button', {name: 'Show conciv launcher'}))
    await expect.element(panel).toBeVisible()

    await page.viewport(1280, 800)
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toBeVisible()
    await expect.poll(() => boxOn(panel)).toEqual({left: 0, top: 0, width: 500, height: 800})
    await page.viewport(375, 800)
    expect(await screen.findByRole('separator', {name: 'Resize chat sheet', value: {now: 512}})).toBeVisible()
    const sheetHandle = screen.getByRole('separator', {name: 'Resize chat sheet'})
    await dragTo(sheetHandle, {x: centreOn(sheetHandle).x, y: centreOn(sheetHandle).y - 80})
    expect(await screen.findByRole('separator', {name: 'Resize chat sheet', value: {now: 592}})).toBeVisible()
    expect(screen.queryByRole('separator', {name: 'Resize chat width'})).not.toBeInTheDocument()
    await page.viewport(1280, 800)
    expect(await screen.findByRole('separator', {name: 'Resize chat width', value: {now: 500}})).toBeVisible()
    await expect.poll(() => boxOn(panel)).toEqual({left: 0, top: 0, width: 500, height: 800})
    await page.viewport(375, 320)
    await expect.element(page.getByRole('button', {name: 'Close chat'})).toBeInViewport()
  })

  test('a plugin view is a status bar tab that keeps what the user typed, its drawer goes back to where it opened, and the last tab of a full bar comes into view when it is shown and when it takes the focus', async () => {
    await page.viewport(375, 800)
    const user = userEvent.setup()
    const shelf = Plugin.define({
      setup(ctx) {
        for (const title of ['Ledger', 'Roadmap', 'Insights'])
          ctx.add(Panel, {
            id: title.toLowerCase(),
            region: 'pane',
            list: () => [{id: title.toLowerCase(), title, pinned: true}],
            render: () => <p>{`${title} for this week`}</p>,
          })
      },
    })
    await mountShell({
      engine: boardEngine(),
      plugins: [{id: 'shelf', plugin: shelf}],
      initialEntries: ['/panel/ses_phone/shell-board:desk?open=true'],
    })

    const desk = page.getByRole('tab', {name: 'Desk', exact: true})
    const publish = page.getByRole('tabpanel', {name: 'Desk', exact: true}).getByRole('button', {name: 'Publish'})
    await expect.element(publish).toBeVisible()
    await expect.element(desk).toHaveAttribute('aria-selected', 'true')
    await expect.element(desk).toBeInViewport({ratio: 0.95})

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

    await user.click(screen.getByRole('tab', {name: 'Chat'}))
    await user.keyboard('{End}')
    await expect.element(desk).toHaveFocus()
    await expect.element(desk).toBeInViewport({ratio: 0.95})
    await user.keyboard('{Enter}')
    await expect.element(publish).toBeVisible()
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
    expect(
      screen.queryByRole('button', {name: 'Session options', description: 'Plan the release'}),
    ).not.toBeInTheDocument()
  })
})

describe('opening and closing the panel', () => {
  test('a page on an engine with no sessions is a browser tab the agent lists before the panel opens, the user opens the panel from the launcher, Tab stays inside it, and the user closes it every way the shell offers', async () => {
    const user = userEvent.setup()
    const engine = shellEngine()
    await mountShell({engine, initialEntries: ['/']})

    expect((await browserTabsOnceAnyShown(engine)).tabs.map((tab) => tab.title)).toEqual([document.title])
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
    await user.click(await screen.findByRole('button', {name: 'Session options', description: 'New session'}))
    expect(await screen.findByRole('dialog', {name: 'Session options'})).toBeVisible()
    await expect.element(await screen.findByRole('button', {name: 'Session: New session'})).toHaveFocus()
    await user.keyboard('{Escape}')
    const layered = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    expect(layered).toBeVisible()
    await expect.element(page.getByRole('dialog', {name: 'Session options', exact: true})).not.toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', {name: 'Session options', description: 'New session'}))
      .toHaveFocus()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(layered).not.toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    const closable = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    await user.click(closable)
    await user.tab()
    const widthHandle = screen.getByRole('separator', {name: 'Resize chat width'})
    expect(widthHandle).toHaveFocus()
    await user.tab({shift: true})
    expect(screen.getByRole('tab', {name: 'Chat', selected: true})).toHaveFocus()
    await user.tab()
    expect(widthHandle).toHaveFocus()
    await user.click(await screen.findByRole('button', {name: 'Close chat'}))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(closable).not.toBeVisible()
  })
})

describe('where the app opens', () => {
  it.each(['/?open=true', '/panel?open=true'])(
    'the address %s opens the newest session, and /panel opens a session started on the engine outside this widget',
    async (address) => {
      const engine = shellEngine(createFakeEngine({sessions: [{id: 'ses_release', title: 'Plan the release'}]}))
      const history = createMemoryHistory({initialEntries: [address]})
      await mountShell({engine, history})

      expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
      expect(
        await screen.findByRole('button', {name: 'Session options', description: 'Plan the release'}),
      ).toBeVisible()

      const {sessionId} = await createORPCClient<EngineClient>(engine.connect().link).sessions.create(undefined)
      history.push('/panel?open=true')
      expect(await screen.findByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()
      expect(history.location.pathname).toBe(`/panel/${sessionId}`)
    },
  )

  test('the address of a session this engine never saw opens that session empty, not the newest one, a rebind to another engine waits for its token and leaves for that engine’s session, and a widget unmounted as it mounts asks its engine for nothing', async () => {
    const user = userEvent.setup()
    const left = shellEngine()
    void mountShell({engine: left})
    cleanup()
    const engine = shellEngine(createFakeEngine({sessions: [{id: 'ses_release', title: 'Plan the release'}]}))
    const second = shellEngine(
      createFakeEngine({
        token: 'second-token',
        sessions: [{id: 'ses_second', title: 'Work on the second engine'}, {id: 'ses_second_fresh'}],
      }),
    )
    const asked = Promise.withResolvers<void>()
    const secondToken = Promise.withResolvers<string>()
    const widget = await mountShell({
      engine,
      rebinds: [second],
      engineToken: () => {
        asked.resolve()
        return secondToken.promise
      },
      initialEntries: ['/panel/ses_shared-by-a-teammate?open=true'],
    })

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Session options', description: 'New session'})).toBeVisible()
    expect(
      screen.queryByRole('button', {name: 'Session options', description: 'Plan the release'}),
    ).not.toBeInTheDocument()

    const rebinding = widget.engine.rebind({apiBase: second.apiBase})
    expect(await Promise.race([rebinding.then(() => 'rebound'), asked.promise.then(() => 'asked for a token')])).toBe(
      'asked for a token',
    )
    secondToken.resolve('second-token')
    await rebinding
    await user.click(
      await screen.findByRole('button', {name: 'Session options', description: 'Work on the second engine'}),
    )
    await user.click(await screen.findByRole('button', {name: 'Session: Work on the second engine'}))
    await expect.element(page.getByRole('option', {name: /^Work on the second engine, /})).toBeVisible()
    expect(page.getByRole('option', {name: /^New session, /}).elements()).toHaveLength(1)
    expect((await createORPCClient<EngineClient>(left.connection.link).sessions.list()).sessions).toEqual([])
  })
})

describe('a named widget across a remount', () => {
  const openedOn = (href: string): HistoryCommand[] => [
    {type: 'entry', index: 0, href, state: {}},
    {type: 'index', index: 0},
  ]

  test('a named widget comes back where it was with the way back, even when it opens on load, a tab opened from it starts there, a rebind starts over on the other engine, a rebind to an engine that kept this tab’s place opens there even when it answers while the rebind’s own move is still resolving, and the first engine still opens where the user left it, nothing shows until the engine answers and then it opens where it was and one click closes it, a draft this browser kept for a session deleted while it was away still moves when the widget reopens on its quick pane over a connection the host already trusted, and an unnamed one starts over', async () => {
    const user = userEvent.setup()
    const engine = boardEngine()
    const browserTab = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000001')
    await mountShell({engine, browserTab, navigation: {widget: 'docs'}})
    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    await user.click(await screen.findByRole('tab', {name: 'Board'}))
    await user.click(await screen.findByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('tab', {name: 'Shortcuts'}))
    expect(await screen.findByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    cleanup()

    const opened = BrowserTabId.parse(`${browserTab}.00000000-0000-4000-8000-000000000002`)
    await mountShell({engine, browserTab: opened, navigation: {widget: 'docs'}})
    expect(await screen.findByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    cleanup()

    const writtenToSecond = Promise.withResolvers<string>()
    const second = shellEngine(
      createFakeEngine({
        token: 'second-token',
        handlers: {
          history: {
            append: ({commands}) => {
              writtenToSecond.resolve(JSON.stringify(commands))
              return 'written'
            },
          },
        },
      }),
    )
    const latestAskedOfThird = Promise.withResolvers<void>()
    const latestOnThird = Promise.withResolvers<void>()
    const third = shellEngine(
      createFakeEngine({
        token: 'second-token',
        sessions: [
          {id: 'ses_newest', title: 'Newest on the third engine'},
          {id: 'ses_saved', title: 'Left open on the third engine'},
        ],
        handlers: {
          sessions: {
            resolve: async ({id}) => {
              if (id === 'ses_newest') {
                latestAskedOfThird.resolve()
                await latestOnThird.promise
              }
              return {sessionId: id ?? 'ses_newest'}
            },
          },
        },
      }),
    )
    const thirdHistory = createORPCClient<EngineClient>(third.connect({token: 'second-token'}).link).history
    const seeded = {widget: 'docs', tab: browserTab, writer: crypto.randomUUID()}
    await thirdHistory.read(seeded)
    await thirdHistory.append({...seeded, commands: openedOn('/panel/ses_saved?open=true'), truncate: true})
    const secondAsked = Promise.withResolvers<void>()
    const secondToken = Promise.withResolvers<string>()
    const widget = await mountShell({
      engine,
      browserTab,
      navigation: {widget: 'docs'},
      rebinds: [second, third],
      engineToken: () => {
        secondAsked.resolve()
        return secondToken.promise
      },
      settings: {defaultOpen: true},
    })
    expect(await screen.findByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    const {sessionId} = await createORPCClient<EngineClient>(engine.connect().link).sessions.resolve({})
    expect((await browserTabsOnceCounted(engine, sessionId, 1)).tabs[0]?.id).toBe(browserTab)
    await user.click(screen.getByRole('link', {name: 'Settings', current: 'page'}))
    expect(await screen.findByRole('tab', {name: 'Board', selected: true})).toBeVisible()
    const rebinding = widget.engine.rebind({apiBase: second.apiBase})
    expect(screen.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    await secondAsked.promise
    expect(screen.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    secondToken.resolve('second-token')
    await rebinding
    expect(screen.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    await user.click(await screen.findByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('link', {name: 'Settings', current: 'page'}))
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect(screen.queryByRole('tab', {name: 'Board', selected: true})).not.toBeInTheDocument()
    expect(await writtenToSecond.promise).not.toContain(sessionId)
    const secondSessions = await createORPCClient<EngineClient>(
      second.connect({token: 'second-token'}).link,
    ).sessions.list()
    expect(secondSessions.sessions.map((session) => session.id)).not.toContain(sessionId)
    const rebindingThird = widget.engine.rebind({apiBase: third.apiBase})
    await latestAskedOfThird.promise
    expect(
      await screen.findByRole('button', {name: 'Session options', description: 'Left open on the third engine'}),
    ).toBeVisible()
    latestOnThird.resolve()
    await rebindingThird
    expect(
      await screen.findByRole('button', {name: 'Session options', description: 'Left open on the third engine'}),
    ).toBeVisible()
    const savedOnThird = await thirdHistory.read({widget: 'docs', tab: browserTab, writer: crypto.randomUUID()})
    expect(JSON.stringify(savedOnThird.commands)).toContain('ses_saved')
    cleanup()

    await mountShell({engine, browserTab, navigation: {widget: 'docs'}})
    expect(await screen.findByRole('tab', {name: 'Board', selected: true})).toBeVisible()
    cleanup()

    const asked = Promise.withResolvers<void>()
    const answer = Promise.withResolvers<void>()
    const slow = shellEngine(
      createFakeEngine({
        sessions: [{id: 'ses_release', title: 'Plan the release'}],
        handlers: {
          history: {
            read: async () => {
              asked.resolve()
              await answer.promise
              return {commands: openedOn('/panel/ses_release?open=true')}
            },
          },
        },
      }),
    )
    const mounted = mountShell({engine: slow, browserTab, navigation: {widget: 'docs'}})
    await asked.promise
    expect(screen.queryByRole('button', {name: /conciv chat$/})).not.toBeInTheDocument()
    answer.resolve()
    await mounted
    expect(await screen.findByRole('button', {name: 'Session options', description: 'Plan the release'})).toBeVisible()
    expect(screen.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Minimize conciv chat'}))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    expect(screen.queryByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()
    cleanup()

    const drafts = memoryDrafts()
    await drafts.setDocument('ses_away', {
      text: 'Finish this later',
      selectionStart: 17,
      selectionEnd: 17,
      attachments: [],
    })
    const away = shellEngine(
      createFakeEngine({
        sessions: [{id: 'ses_away', title: 'Work done elsewhere'}],
        handlers: {
          history: {
            read: () => ({commands: openedOn(`/quick?panes=${JSON.stringify(['ses_away'])}&focus=0`)}),
          },
        },
      }),
    )
    await createORPCClient<EngineClient>(away.connect().link).sessions.delete({sessionId: 'ses_away'})
    await away.connection.trust.requestTrust()
    await mountShell({engine: away, drafts, browserTab, navigation: {widget: 'docs'}})
    expect(await screen.findByText('This session was deleted')).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'New session'}))
    const carried = await screen.findByRole('textbox', {name: 'Message the conciv agent'})
    expect(await within(carried).findByText('Finish this later')).toBeVisible()
    cleanup()

    await mountShell({engine, navigation: {widget: undefined}})
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    expect(screen.queryByRole('tablist', {name: 'Settings sections'})).not.toBeInTheDocument()
  })
})

describe('a page that docks the chat', () => {
  test('the docked chat opens on load with no close control', async () => {
    await mountShell({engine: shellEngine(), settings: {surface: 'dock'}, initialEntries: ['/panel']})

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

    await expect.element(page.getByText(STALE, {exact: true})).toBeVisible()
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
  test('a sign-in link already spent opens the code entry and says so, a browser with no token logs in with the code the dev server prints, is told when the engine revokes it with the composer locked and focus on Log in, and logging in again gives the composer its focus back', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine({loggedIn: false}))
    const history = createMemoryHistory({initialEntries: ['/']})
    await mountShell({engine, history, loginCode: '123456'})

    const spent = await screen.findByRole('dialog', {name: 'Authorize conciv'})
    const spentNotice = 'That sign-in link was already used or has expired. Enter the code your terminal prints.'
    expect(await within(spent).findByText(spentNotice)).toBeVisible()
    expect(within(spent).getByRole('textbox', {name: 'Digit 1 of 6'})).toBeVisible()
    await expect.poll(() => engine.loginCode()).toMatch(/^\d{6}$/)
    await user.click(within(spent).getByRole('link', {name: 'Close'}))
    await expect.element(page.getByRole('dialog', {name: 'Authorize conciv'})).not.toBeInTheDocument()

    const fab = await screen.findByRole('button', {name: 'Unauthorized. Authorize conciv'})
    await browserInput.pointer([{target: fab, keys: '[MouseLeft>]'}, {coords: {x: 20, y: 400}}, {keys: '[/MouseLeft]'}])
    const lockedTab = await screen.findByRole('button', {name: 'Unauthorized. Authorize conciv'})
    await user.click(lockedTab)
    const dialog = await screen.findByRole('dialog', {name: 'Authorize conciv'})
    expect(dialog).toBeVisible()
    expect(history.location.pathname).toBe('/login')

    const firstDigit = within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'})
    await user.click(firstDigit)
    const checking = engine.hold('auth.exchange')
    await user.keyboard('000000')
    await checking.started
    expect(within(dialog).getByRole('status')).toHaveTextContent('Authorizing…')
    expect(firstDigit).toBeDisabled()
    expect(within(dialog).getByRole('button', {name: 'Send a new code'})).toBeDisabled()
    checking.release()
    const mismatch = "That code didn't match. Check your terminal and try again."
    expect(await within(dialog).findByText(mismatch)).toBeVisible()
    await expect.element(firstDigit).toHaveFocus()
    expect(firstDigit).toBeEnabled()
    expect(within(dialog).getByRole('button', {name: 'Send a new code'})).toBeEnabled()
    await user.keyboard('0')
    await expect.poll(() => within(dialog).queryByText(mismatch)).toBeNull()
    await user.keyboard('00000')
    expect(await within(dialog).findByText(mismatch)).toBeVisible()
    for (const told of [mismatch, mismatch, 'That code expired. A new code was printed in your terminal.']) {
      await user.type(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}), '000000')
      expect(await within(dialog).findByText(told)).toBeVisible()
    }
    engine.drop()
    await user.type(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'}), '000000')
    expect(await within(dialog).findByText('Something went wrong while authorizing. Please try again.')).toBeVisible()
    await user.click(within(dialog).getByRole('button', {name: 'Send a new code'}))
    expect(await within(dialog).findByText('Could not ask the dev server for a code. Please try again.')).toBeVisible()
    engine.recover()
    await user.click(within(dialog).getByRole('button', {name: 'Send a new code'}))
    expect(await within(dialog).findByText('A new code was printed in your terminal.')).toBeVisible()
    await expect.element(within(dialog).getByRole('textbox', {name: 'Digit 1 of 6'})).toHaveFocus()
    await user.keyboard(engine.loginCode())

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    expect(await screen.findByRole('button', {name: 'Minimize conciv chat'})).toBeVisible()
    expect(screen.queryByRole('dialog', {name: 'Authorize conciv'})).not.toBeInTheDocument()
    await expect.element(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    const session = history.location.pathname
    expect(session).toMatch(/^\/panel\/ses_[^/]+$/)
    engine.revokeBrowsers()
    expect(await screen.findByText('This browser is no longer authorized to use conciv.')).toBeVisible()
    expect(screen.getByRole('button', {name: 'This browser is no longer authorized to use conciv.'})).toBeDisabled()
    const logIn = screen.getByRole('link', {name: 'Log in'})
    expect(logIn).toBeVisible()
    await expect.element(logIn).toHaveFocus()
    const lockedComposer = screen.getByRole('textbox', {name: 'Message the conciv agent'})
    await user.type(lockedComposer, 'Ship it')
    expect(lockedComposer).toHaveTextContent('')
    expect(screen.queryByText('Ship it')).not.toBeInTheDocument()

    await user.click(logIn)
    const again = await screen.findByRole('dialog', {name: 'Authorize conciv'})
    expect(history.location.pathname).toBe(`${session}/login`)
    await expect.poll(() => engine.loginCode()).toMatch(/^\d{6}$/)
    await user.click(within(again).getByRole('textbox', {name: 'Digit 1 of 6'}))
    await user.keyboard(engine.loginCode())
    await expect.element(screen.getByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    expect(history.location.pathname).toBe(session)
    expect(screen.queryByRole('link', {name: 'Log in'})).not.toBeInTheDocument()
  })
})

describe('a plugin tab, its dialogs and its overlay', () => {
  test('a lazy plugin tab shows the shell loader only after a short wait and until its chunk loads, and a failed chunk crashes it, a plugin tab that crashes says so and comes back on Retry, while the page plugin the config turns off stays off in the engine and the page', async () => {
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
    expect(await within(shelfPanel).findByRole('progressbar', {hidden: true})).not.toBeVisible()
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
