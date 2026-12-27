import {describe, expect, test} from 'vitest'
import {cleanup, screen, within, render} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createORPCClient} from '@orpc/client'
import type {Log as EvlogLog} from 'evlog'
import {createFakeEngine, type FakePluginInfo} from '@internal/test-utils'
import type {EngineClient} from '@conciv/client'
import {Plugin, TitlebarItem} from '@conciv/frontend-plugin-api'
import {pressSettings} from '../utils/connection-card.js'
import {mountShell, shellEngine} from '../utils/mount-shell.js'
import {addSession} from '../utils/engine-client.js'
import {localBundle, statusItemsPlugin} from '../utils/sample-plugins.js'
import releaseTrain from '../fixtures/plugins/release-train/plugin-experimental.js?raw'
import shellBoard from '../fixtures/plugins/shell-board/plugin-experimental.js?raw'
import terminal from '../fixtures/plugins/terminal/plugin-experimental.js?raw'
import {page, userEvent as browserInput, userEvent as browserUserEvent} from 'vitest/browser'
import {createMemoryHistory} from '@tanstack/solid-router'

describe('moving around settings', () => {
  test('settings open on General, also after the user left another section and when an agent opens them, and only what the agent changed is logged as info', async () => {
    const user = userEvent.setup()
    const engine = shellEngine()
    const client = createORPCClient<EngineClient>(engine.connect().link)
    const componentChanges = async () =>
      (await client.logs.query({text: 'a component changed', limit: 50})).events.map(({level, data}) => ({
        level,
        label: data?.label,
        source: data?.source,
      }))
    await mountShell({engine})
    const engineLevels = await client.logs.level()
    await client.settings.set({scope: 'global', namespace: 'conciv', key: 'logLevel', value: 'debug'})
    for await (const {level} of engineLevels) if (level === 'debug') break

    await pressSettings(user)
    expect(await screen.findByRole('tab', {name: 'General', selected: true})).toBeVisible()
    expect(await screen.findByRole('radio', {name: 'Auto'})).toBeChecked()

    await browserInput.click(screen.getByRole('tab', {name: 'Shortcuts'}))
    expect(await screen.findByRole('button', {name: 'Open or close conciv'})).toBeVisible()
    expect(screen.getByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    await pressSettings(user, 'page')
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect(screen.queryByRole('tablist', {name: 'Settings sections'})).not.toBeInTheDocument()

    await pressSettings(user)
    expect(await screen.findByRole('tab', {name: 'General', selected: true})).toBeVisible()

    await pressSettings(user, 'page')
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    const [tab] = (await client.tabs.list({})).tabs
    engine.emit('rpc.conciv.ui-agent.call', {
      requestId: 'agent-opens-settings',
      tabId: tab?.id,
      request: {
        type: 'act',
        steps: [
          {ref: 'Connection', action: 'press', args: []},
          {ref: 'Settings', action: 'press', args: []},
        ],
        callId: 'agent-call',
      },
    })
    expect(await screen.findByRole('tab', {name: 'General', selected: true})).toBeVisible()

    engine.emit('rpc.conciv.ui-agent.call', {
      requestId: 'agent-goes-to-shortcuts',
      tabId: tab?.id,
      request: {
        type: 'act',
        steps: [{ref: 'Settings sections', action: 'setValue', args: ['Shortcuts']}],
        callId: 'agent-call',
      },
    })
    expect(await screen.findByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()
    await expect.poll(componentChanges).toContainEqual({level: 'info', label: 'Settings sections', source: 'agent'})
    expect(await componentChanges()).toContainEqual({level: 'debug', label: 'Settings sections', source: 'mouse'})
  })
})

describe('settings for this project and for all projects', () => {
  test('a value saved for all projects shows here until this project overrides it, also when another client writes it, and a Log level another client saves for all projects shows here and the engine stores the debug lines of the widget only from then on, a widget line is stored again after a reconnect, Redact logs turns on for all projects, a plugin load failure the widget logs through Effect is stored, the Log level the user picks for all projects applies to the engine and the widget, one picked for this project overrides it, and tabbing on to Redact logs keeps the Settings heading in the panel', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine({settings: {'global:conciv': {colorScheme: 'dark'}}}))
    const otherClient = createORPCClient<EngineClient>(engine.connect().link)
    const widgetLog = Promise.withResolvers<EvlogLog>()
    await mountShell({
      engine,
      plugins: [{id: 'lines', plugin: Plugin.define({setup: (ctx) => widgetLog.resolve(ctx.log)}), builtin: true}],
    })
    const log = await widgetLog.promise
    await pressSettings(user)

    expect(await screen.findByRole('radio', {name: 'Dark'})).toBeChecked()
    const fromAllProjects = screen.getByText('From all projects')
    expect(fromAllProjects).toBeVisible()
    await user.hover(screen.getByRole('button', {name: 'Connection'}))
    await expect.element(page.getByRole('tooltip')).toHaveTextContent('Connection')
    await user.hover(fromAllProjects)
    await expect.element(page.getByRole('tooltip')).not.toBeInTheDocument()

    await user.click(screen.getByRole('switch', {name: 'All projects'}))
    expect(await screen.findByRole('switch', {name: 'All projects', checked: true})).toBeChecked()
    expect(screen.getByRole('radio', {name: 'Dark'})).toBeChecked()
    expect(screen.queryByText('From all projects')).not.toBeInTheDocument()

    await otherClient.settings.set({scope: 'project', namespace: 'conciv', key: 'colorScheme', value: 'light'})
    expect(await screen.findByText('This project overrides it')).toBeVisible()
    expect(screen.getByRole('radio', {name: 'Dark'})).toBeChecked()

    await user.click(screen.getByRole('switch', {name: 'All projects'}))
    expect(await screen.findByRole('radio', {name: 'Light'})).toBeChecked()
    expect(screen.queryByText('From all projects')).not.toBeInTheDocument()

    const stored = await otherClient.logs.tail({source: 'client', where: 'data.action == "settings"'})
    log.debug({message: 'a debug line before debug', action: 'settings'})
    log.error({message: 'an error line after it', action: 'settings'})
    expect((await stored.next()).value).toMatchObject({level: 'error', message: 'an error line after it'})
    await otherClient.settings.set({scope: 'global', namespace: 'conciv', key: 'logLevel', value: 'debug'})
    expect(await screen.findByText('From all projects')).toBeVisible()
    expect(screen.getByRole('combobox', {name: 'Log level'})).toHaveTextContent('Debug')
    log.debug({message: 'a debug line at debug', action: 'settings'})
    expect((await stored.next()).value).toMatchObject({
      level: 'debug',
      source: 'client',
      service: 'conciv-widget',
      message: 'a debug line at debug',
    })
    await stored.return()
    expect((await otherClient.logs.query({text: 'a debug line before debug', limit: 10})).events).toEqual([])

    engine.reconnect()
    const afterReconnect = createORPCClient<EngineClient>(engine.connect().link)
    const levels = async () => {
      const changes = await afterReconnect.logs.level()
      const first = await changes.next()
      await changes.return()
      return first.value
    }

    const failedImport =
      'http://localhost:5173/node_modules/.vite/deps/@conciv_it_n_@conciv_protocol_n_@conciv_types.js'
    log.warn({
      message: 'a module failed to load',
      action: 'module load',
      url: failedImport,
      reporter: 'ada@example.com',
    })
    await expect
      .poll(async () => (await afterReconnect.logs.query({text: 'a module failed to load', limit: 1})).events[0]?.data)
      .toMatchObject({url: failedImport, reporter: 'ada@example.com'})

    await user.click(screen.getByRole('switch', {name: 'All projects'}))
    expect(await screen.findByRole('switch', {name: 'All projects', checked: true})).toBeChecked()
    await user.click(screen.getByRole('switch', {name: 'Redact logs'}))
    expect(await screen.findByRole('switch', {name: 'Redact logs', checked: true})).toBeChecked()
    await expect.poll(levels).toMatchObject({level: 'debug', redact: true, from: {level: 'global', redact: 'global'}})
    engine.setBundles([
      {
        info: {
          id: 'notes for ada@example.com',
          source: {type: 'local', path: 'conciv/plugins/notes'},
          features: {experimental: true},
          state: {status: 'active'},
        },
      },
    ])
    await expect
      .poll(
        async () =>
          (await afterReconnect.logs.query({text: 'plugin bundle read failed', where: 'source == "client"', limit: 1}))
            .events,
      )
      .toHaveLength(1)

    await user.click(screen.getByRole('combobox', {name: 'Log level'}))
    await user.click(await screen.findByRole('option', {name: 'Info'}))
    await expect.poll(levels).toMatchObject({level: 'info', redact: true, from: {level: 'global'}})
    expect(await afterReconnect.settings.all({scope: 'global', namespace: 'conciv'})).toMatchObject({
      value: {logLevel: 'info', logRedact: true},
    })

    await user.click(screen.getByRole('switch', {name: 'All projects'}))
    expect(await screen.findByRole('switch', {name: 'All projects', checked: false})).not.toBeChecked()
    expect(screen.getByRole('combobox', {name: 'Log level'})).toHaveTextContent('Info')
    await user.click(screen.getByRole('combobox', {name: 'Log level'}))
    await user.click(await screen.findByRole('option', {name: 'Warn'}))
    await expect.poll(levels).toMatchObject({level: 'warn', redact: true, from: {level: 'project', redact: 'global'}})

    await user.tab()
    expect(screen.getByRole('switch', {name: 'Redact logs'})).toHaveFocus()
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the heading sits inside the panel rather than scrolled off its top edge: a relation between two parts, which survives a token change
    const panel = screen.getByRole('dialog', {name: 'conciv chat agent'}).getBoundingClientRect()
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the other half of that relation; neither side is compared with a number
    expect(screen.getByRole('heading', {name: 'Settings'}).getBoundingClientRect().top).toBeGreaterThanOrEqual(
      panel.top,
    )
  })
})

describe('resetting settings', () => {
  test('the user resets the shortcuts, then every setting of this project', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(
      createFakeEngine({
        settings: {'project:conciv': {commandShortcuts: {togglePanel: ['Mod+K']}, colorScheme: 'dark'}},
      }),
    )
    const sessionId = await addSession(engine, 'Reset')
    await mountShell({engine, initialEntries: [`/panel/${sessionId}/settings/general?open=true`]})
    expect(await screen.findByRole('radio', {name: 'Dark', checked: true})).toBeVisible()

    await user.click(screen.getByRole('tab', {name: 'Advanced'}))
    await user.click(await screen.findByRole('button', {name: 'Reset shortcuts'}))
    expect(await screen.findByText('Settings reset')).toBeVisible()
    await user.click(screen.getByRole('tab', {name: 'Shortcuts'}))
    expect(await screen.findByText(/^(Ctrl|Cmd)\+Period$/)).toBeVisible()
    expect(screen.queryByText(/^(Ctrl|Cmd)\+K$/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', {name: 'Advanced'}))
    await user.click(await screen.findByRole('link', {name: 'Reset all'}))
    const dialog = await screen.findByRole('alertdialog', {name: 'Reset all settings?'})
    await user.keyboard('{Escape}')
    await expect.element(dialog).not.toBeInTheDocument()
    expect(screen.getByRole('tab', {name: 'Advanced', selected: true})).toBeVisible()
    await user.click(screen.getByRole('link', {name: 'Reset all'}))
    const confirm = await screen.findByRole('alertdialog', {name: 'Reset all settings?'})
    await user.click(within(confirm).getByRole('button', {name: 'Reset everything'}))
    expect(await screen.findByRole('link', {name: 'Reset all'})).toBeVisible()
    await user.click(screen.getByRole('tab', {name: 'General'}))
    expect(await screen.findByRole('radio', {name: 'Auto', checked: true})).toBeVisible()
    expect(screen.queryByRole('alertdialog', {name: 'Reset all settings?'})).not.toBeInTheDocument()
    await pressSettings(user, 'page')
    expect(await screen.findByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
  })
})

describe('letting the agent inspect conciv', () => {
  test('the user turns the switch on and the eye in the address bar says so, off again, then on, the eye opens Settings › Advanced and closing Settings returns to the tab the eye was clicked on, and Reset all turns it off', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine({bundles: [localBundle('shell-board', shellBoard)]}))
    const sessionId = await addSession(engine, 'Inspect')
    await mountShell({engine, initialEntries: [`/panel/${sessionId}/settings/advanced?open=true`]})
    const toggle = await screen.findByRole('switch', {name: 'Let the agent inspect conciv', checked: false})
    const eye = page.getByRole('button', {name: 'The agent can inspect conciv'})
    expect(screen.queryByRole('group', {name: 'Status'})).not.toBeInTheDocument()

    await user.click(toggle)
    expect(await screen.findByRole('switch', {name: 'Let the agent inspect conciv', checked: true})).toBeVisible()
    const status = await screen.findByRole('group', {name: 'Status'})
    const eyeButton = within(status).getByRole('button', {name: 'The agent can inspect conciv'})
    expect(within(status).getAllByRole('button')).toEqual([eyeButton])
    await user.hover(eyeButton)
    await expect
      .element(page.getByRole('group', {name: 'Status'}).getByRole('group'))
      .toHaveTextContent('The agent can inspect conciv')
    expect(screen.getAllByText('The agent can inspect conciv')).toHaveLength(1)

    await user.click(screen.getByRole('switch', {name: 'Let the agent inspect conciv'}))
    expect(await screen.findByRole('switch', {name: 'Let the agent inspect conciv', checked: false})).toBeVisible()
    await expect.element(eye).not.toBeInTheDocument()

    await user.click(screen.getByRole('switch', {name: 'Let the agent inspect conciv'}))
    await user.click(screen.getByRole('tab', {name: 'General'}))
    expect(await screen.findByRole('tab', {name: 'General', selected: true})).toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'The agent can inspect conciv'}))
    expect(await screen.findByRole('tab', {name: 'Advanced', selected: true})).toBeVisible()
    await pressSettings(user, 'page')
    const views = screen.getByRole('tablist', {name: 'Session views'})
    await user.click(await within(views).findByRole('tab', {name: 'Board'}))
    expect(await within(views).findByRole('tab', {name: 'Board', selected: true})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'The agent can inspect conciv'}))
    expect(await screen.findByRole('tab', {name: 'Advanced', selected: true})).toBeVisible()
    await pressSettings(user, 'page')
    expect(await within(views).findByRole('tab', {name: 'Board', selected: true})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'The agent can inspect conciv'}))
    await user.click(await screen.findByRole('link', {name: 'Reset all'}))
    const confirm = await screen.findByRole('alertdialog', {name: 'Reset all settings?'})
    await user.click(within(confirm).getByRole('button', {name: 'Reset everything'}))
    expect(await screen.findByRole('switch', {name: 'Let the agent inspect conciv', checked: false})).toBeVisible()
    await expect.element(eye).not.toBeInTheDocument()
  })
})

describe('plugins in settings', () => {
  test('a server plugin turned off elsewhere shows off in its settings row, and the user turns it on', async () => {
    const user = userEvent.setup()
    await mountShell({
      engine: shellEngine(
        createFakeEngine({
          settings: {'global:plugin-enable': {'release-train': false}},
          bundles: [localBundle('release-train', releaseTrain, {server: true})],
        }),
      ),
    })
    await pressSettings(user)
    await user.click(await screen.findByRole('tab', {name: 'Plugins'}))
    expect(await screen.findByRole('switch', {name: 'release-train', checked: false})).toBeVisible()
    expect(screen.getByText('Server')).toBeVisible()
    expect(
      screen.getByText(
        `Switches turn off only a plugin's page UI. Add "-<id>" to the plugins option of conciv() in your build config to turn off its server part.`,
      ),
    ).toBeVisible()

    await user.click(screen.getByRole('switch', {name: 'release-train'}))
    await pressSettings(user, 'page')
    expect(await screen.findByText('Next train at noon')).toBeVisible()
  })

  test('a plugin added to the project while the Plugins section is open joins the list', async () => {
    const user = userEvent.setup()
    const releaseTrainBundle = localBundle('release-train', releaseTrain, {server: true})
    const engine = shellEngine(createFakeEngine({bundles: [releaseTrainBundle]}))
    await mountShell({engine})
    await pressSettings(user)
    await user.click(await screen.findByRole('tab', {name: 'Plugins'}))
    expect(await screen.findByRole('switch', {name: 'release-train'})).toBeVisible()
    expect(screen.queryByText('desk-notes')).not.toBeInTheDocument()

    engine.setBundles([releaseTrainBundle, localBundle('desk-notes', terminal)])

    expect(await screen.findByText('desk-notes')).toBeVisible()
    expect(screen.getByRole('switch', {name: 'release-train'})).toBeVisible()
  })

  test('a plugin page joins the sections and its section shows in General, an unknown plugin page opens General with Chat the selected session tab when the view they were opened from is gone, a plugin under a built-in ID is not loaded, a plugin the page passes under a built-in ID is not loaded and the later of two page plugins with one ID is skipped while the widget mounts, and a plugin the engine failed to set up shows the option it refused', async () => {
    const user = userEvent.setup()
    const tanstack: FakePluginInfo = {
      source: {type: 'package', target: '@conciv/plugin-tanstack'},
      features: {server: true},
      state: {status: 'failed', error: 'Invalid option bundlerWaitMs: expected a number of at least 1, received 0'},
      options: {bundlerWaitMs: 0},
    }
    await mountShell({
      engine: shellEngine(
        createFakeEngine({
          sessions: [{id: 'ses_desk', title: 'Desk'}],
          bundles: [localBundle('shell-board', shellBoard), localBundle('terminal', terminal), {info: tanstack}],
        }),
      ),
      plugins: [
        {id: 'terminal', plugin: Plugin.define({setup: () => undefined}), builtin: true},
        statusItemsPlugin,
        {
          id: 'status-items',
          plugin: Plugin.define({
            setup: (ctx) => void ctx.add(TitlebarItem, {id: 'tests', label: 'Tests fail', icon: 'flask-conical'}),
          }),
        },
        {id: 'grab.picker', plugin: Plugin.define({setup: () => undefined})},
      ],
      initialEntries: ['/panel/ses_desk/settings/plugins/nowhere?open=true&from=shell-board:gone'],
    })

    expect(await screen.findByRole('tab', {name: 'General', selected: true})).toBeVisible()
    const views = screen.getByRole('tablist', {name: 'Session views'})
    expect(await within(views).findByRole('tab', {name: 'Chat', selected: true})).toBeVisible()
    expect(await screen.findByText('Deploy notes live here')).toBeVisible()

    await user.click(screen.getByRole('tab', {name: 'Deploy targets'}))
    expect(await screen.findByText('Ship to staging first')).toBeVisible()
    expect(screen.getByRole('tab', {name: 'Deploy targets', selected: true})).toBeVisible()

    expect(await screen.findByRole('button', {name: 'Tests pass'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Tests fail'})).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', {name: 'Plugins'}))
    expect(await screen.findAllByText('Not loaded. A built-in plugin already uses this ID.')).toHaveLength(2)
    expect(screen.getByText('grab.picker')).toBeVisible()
    expect(screen.queryByRole('switch', {name: 'grab.picker'})).not.toBeInTheDocument()
    expect(screen.getAllByRole('switch', {name: 'status-items'})).toHaveLength(1)
    expect(await screen.findByText(/bundlerWaitMs/)).toBeVisible()
    expect(screen.getByText('Failed')).toBeVisible()
  })
})

describe('the general settings change the panel', () => {
  test('the user picks a colour mode, a skin, a chat width, hides the launcher and brings it back, docks the panel on the top edge from the Position setting and floats it again, closes the panel with a page click, which leaves no open in the address while opening puts open=true there, and the host closes it while it opens, and the chat width stays after a reload', async () => {
    const user = userEvent.setup()
    const history = createMemoryHistory({initialEntries: ['/panel?open=true']})
    const engine = shellEngine()
    const widget = await mountShell({engine, history})
    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await pressSettings(user)

    await user.click(await screen.findByRole('radio', {name: 'Dark'}))
    await user.click(screen.getByRole('radio', {name: 'Terminal'}))
    await user.click(screen.getByRole('radio', {name: 'Wide'}))
    await user.click(screen.getByRole('combobox', {name: 'Launcher'}))
    await user.click(await screen.findByRole('option', {name: 'Hidden'}))
    await user.click(screen.getByRole('switch', {name: 'Close on outside click'}))
    await pressSettings(user, 'page')
    await pressSettings(user)
    expect(await screen.findByRole('switch', {name: 'Close on outside click', checked: true})).toBeVisible()
    expect(screen.getByRole('radio', {name: 'Dark'})).toBeChecked()
    expect(screen.getByRole('radio', {name: 'Terminal'})).toBeChecked()
    expect(screen.getByRole('radio', {name: 'Wide'})).toBeChecked()
    expect(screen.getByRole('combobox', {name: 'Launcher'})).toHaveTextContent('Hidden')
    expect(screen.queryByRole('button', {name: 'Minimize conciv chat'})).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', {name: 'Position'})).not.toBeInTheDocument()

    await browserUserEvent.keyboard('{ControlOrMeta>}.{/ControlOrMeta}')
    await expect.element(panel).not.toBeVisible()
    await browserUserEvent.keyboard('{ControlOrMeta>}.{/ControlOrMeta}')
    await expect.element(panel).toBeVisible()
    const outsideClickSwitch = screen.getByRole('switch', {name: 'Close on outside click'})
    outsideClickSwitch.focus()
    const otherClient = createORPCClient<EngineClient>(engine.connect().link)
    await otherClient.settings.set({scope: 'project', namespace: 'conciv', key: 'launcher', value: 'mascot'})
    await expect.element(page.getByRole('button', {name: 'Minimize conciv chat'})).toBeVisible()
    await expect.element(page.getByRole('switch', {name: 'Close on outside click'})).toHaveFocus()
    await otherClient.settings.set({scope: 'project', namespace: 'conciv', key: 'launcher', value: 'hidden'})
    await expect.element(page.getByRole('button', {name: 'Minimize conciv chat'})).not.toBeInTheDocument()

    await user.click(screen.getByRole('combobox', {name: 'Launcher'}))
    await user.click(await screen.findByRole('option', {name: 'Mascot'}))
    expect(await screen.findByRole('button', {name: 'Minimize conciv chat'})).toBeVisible()
    expect(await screen.findByRole('combobox', {name: 'Position'})).toBeVisible()
    await user.click(screen.getByRole('combobox', {name: 'Position'}))
    const places = await screen.findAllByRole('option')
    expect(places.map((place) => place.textContent)).toEqual(['Floating', 'Top', 'Bottom', 'Left', 'Right'])
    await user.click(screen.getByRole('option', {name: 'Top'}))
    await expect.element(page.getByRole('combobox', {name: 'Position'})).toHaveTextContent('Top')
    await expect.element(page.getByRole('group', {name: 'conciv launcher'})).toHaveAttribute('data-edge', 'top')
    await user.click(screen.getByRole('combobox', {name: 'Position'}))
    await user.click(await screen.findByRole('option', {name: 'Floating'}))
    await expect.element(page.getByRole('combobox', {name: 'Position'})).toHaveTextContent('Floating')

    render(() => <p>The host page</p>)
    render(() => <input aria-label="A host field" />)
    expect(new URLSearchParams(history.location.search).get('open')).toBe('true')
    await user.click(screen.getByText('The host page'))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(panel).not.toBeVisible()
    expect(new URLSearchParams(history.location.search).has('open')).toBe(false)

    const hostField = screen.getByRole('textbox', {name: 'A host field'})
    hostField.focus()
    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    await expect.element(panel).toBeVisible()
    await user.click(screen.getByText('The host page'))
    await expect.element(panel).not.toBeVisible()
    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    await expect.element(panel).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Minimize conciv chat'}))
    await expect.element(panel).not.toBeVisible()
    await expect.element(hostField).toHaveFocus()
    expect(screen.getByRole('button', {name: 'Open conciv chat'})).not.toHaveFocus()

    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    await expect.element(panel).toBeVisible()
    await user.click(screen.getByText('The host page'))
    await expect.element(panel).not.toBeVisible()
    history.push('/panel?open=true')
    await expect.element(panel).toBeVisible()
    history.back()
    await expect.element(panel).not.toBeVisible()
    await expect.element(hostField).toHaveFocus()

    const closed = Promise.withResolvers<string>()
    const unsubscribe = history.subscribe(({location}) => {
      if (!location.search.includes('open=true')) closed.resolve(location.pathname)
    })
    const opening = widget.run('open')
    const closing = widget.run('close')
    expect(await closed.promise).toMatch(/^\/panel\//)
    await Promise.all([opening, closing])
    unsubscribe()
    expect(screen.getByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(panel).not.toBeVisible()

    cleanup()

    await mountShell({engine, history: createMemoryHistory({initialEntries: ['/panel?open=true']})})
    await pressSettings(user)
    expect(await screen.findByRole('radio', {name: 'Wide'})).toBeChecked()
  })

  test('a project that chose to open on page load shows the panel when the page loads, and leaves the quick terminal alone', async () => {
    await mountShell({
      engine: shellEngine(createFakeEngine({settings: {'project:conciv': {openOnLoad: true}}})),
      initialEntries: ['/'],
    })

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    cleanup()

    const quickEngine = shellEngine()
    const pane = await addSession(quickEngine, 'Quick')
    await mountShell({
      engine: quickEngine,
      settings: {defaultOpen: true},
      initialEntries: [`/quick?panes=${JSON.stringify([pane])}&focus=0`],
    })

    expect(await screen.findByRole('separator', {name: 'Resize quick terminal height'})).toBeVisible()
    expect(screen.queryByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()
    cleanup()

    const docked = shellEngine()
    const dockedPane = await addSession(docked, 'Docked')
    const dockedHistory = createMemoryHistory({
      initialEntries: [`/quick?panes=${JSON.stringify([dockedPane])}&focus=0`],
    })
    await mountShell({engine: docked, settings: {surface: 'dock'}, history: dockedHistory})

    expect(await screen.findByRole('separator', {name: 'Resize quick terminal height'})).toBeVisible()
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    expect(dockedHistory.location.pathname).toBe('/quick')
  })

  test('a launcher and an open on load set by the page are shown locked in settings, and the page opens the panel even while the preferences never load', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), settings: {launcher: 'native', defaultOpen: true}, initialEntries: ['/']})

    expect(await screen.findByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    await pressSettings(user)
    expect(await screen.findByRole('combobox', {name: 'Launcher'})).toHaveTextContent('Native')
    expect(screen.getByText('Set in conciv({launcher}) by this project.')).toBeVisible()
    expect(screen.getByText('Set in conciv({defaultOpen}) by this project.')).toBeVisible()
    cleanup()

    await mountShell({
      engine: shellEngine(createFakeEngine({handlers: {settings: {changes: () => new Promise<never>(() => {})}}})),
      settings: {launcher: 'native', defaultOpen: true},
      initialEntries: ['/'],
    })

    const openedWithoutPreferences = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await pressSettings(user)
    expect(await within(openedWithoutPreferences).findByRole('progressbar')).toBeVisible()
    expect(screen.queryByRole('combobox', {name: 'Launcher'})).not.toBeInTheDocument()
    expect(openedWithoutPreferences).toBeVisible()
    expect(screen.queryByRole('combobox', {name: 'Launcher'})).not.toBeInTheDocument()
    expect(openedWithoutPreferences).toBeVisible()
  })
})

describe('dragging a settings switch', () => {
  test('a drag cancelled with Escape leaves the switch as it was, and a drag past the middle turns the setting on', async () => {
    const user = userEvent.setup()
    render(() => <p>The host page</p>)
    await mountShell({engine: shellEngine()})
    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await pressSettings(user)
    const outsideClick = await screen.findByRole<HTMLInputElement>('switch', {name: 'Close on outside click'})
    const control = outsideClick.closest('label') ?? outsideClick

    await browserInput.pointer([
      {target: control, coords: {x: 4, y: 9}, keys: '[MouseLeft>]'},
      {target: control, coords: {x: 28, y: 9}},
    ])
    expect(await screen.findByRole('switch', {name: 'Close on outside click', checked: true})).toBeVisible()
    await browserInput.keyboard('{Escape}')
    expect(await screen.findByRole('switch', {name: 'Close on outside click', checked: false})).toBeVisible()
    await browserInput.pointer('[/MouseLeft]')
    expect(screen.getByRole('switch', {name: 'Close on outside click'})).not.toBeChecked()
    await browserInput.click(screen.getByText('The host page'))
    expect(panel).toBeVisible()

    await browserInput.pointer([
      {target: control, coords: {x: 4, y: 9}, keys: '[MouseLeft>]'},
      {target: control, coords: {x: 28, y: 9}, keys: '[/MouseLeft]'},
    ])
    expect(await screen.findByRole('switch', {name: 'Close on outside click', checked: true})).toBeVisible()
    await browserInput.click(screen.getByText('The host page'))
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(panel).not.toBeVisible()
  })
})

describe('the host page declares a skin in --conciv-skin', () => {
  test('a skin conciv ships is taken from the page and the Skin row says the page set it', async () => {
    const user = userEvent.setup()
    render(() => <style>{'body { --conciv-skin: terminal; }'}</style>)
    await mountShell({engine: shellEngine()})
    await pressSettings(user)

    expect(await screen.findByText('Set by the page in --conciv-skin')).toBeVisible()
    expect(screen.getByRole('radio', {name: 'Terminal'})).toBeChecked()
  })

  test('a page skin neon that conciv does not ship is not taken, and the Skin row keeps the user choice', async () => {
    const user = userEvent.setup()
    render(() => <style>{'body { --conciv-skin: neon; }'}</style>)
    await mountShell({engine: shellEngine()})
    await pressSettings(user)

    expect(await screen.findByRole('radio', {name: 'Conciv'})).toBeChecked()
    expect(screen.queryByText('Set by the page in --conciv-skin')).not.toBeInTheDocument()
  })
})

describe('recording keyboard shortcuts', () => {
  test('the user records a new panel key that then works, clears one, cancels one and moves a clashing one, sees the shortcuts in sections with the fixed launcher and panel keys, and moves magnet mode to new keys that then snap the launcher to a corner', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine()})
    const panel = await screen.findByRole('dialog', {name: 'conciv chat agent'})
    await pressSettings(user)
    await user.click(await screen.findByRole('tab', {name: 'Shortcuts'}))

    await user.click(await screen.findByRole('button', {name: 'Open or close conciv'}))
    expect(await screen.findByRole('button', {name: 'Open or close conciv', pressed: true})).toBeVisible()
    await user.keyboard('{Control>}k{/Control}')
    expect(await screen.findByRole('button', {name: 'Open or close conciv', pressed: false})).toBeVisible()
    expect(await screen.findByText(/^(Ctrl|Control)\+K$/)).toBeVisible()

    await pressSettings(user, 'page')
    await user.click(await screen.findByRole('textbox', {name: 'Message the conciv agent'}))
    expect(screen.getByRole('textbox', {name: 'Message the conciv agent'})).toHaveFocus()
    await browserUserEvent.keyboard('{ControlOrMeta>}.{/ControlOrMeta}')
    await user.keyboard('{Control>}k{/Control}')
    expect(await screen.findByRole('button', {name: 'Open conciv chat'})).toBeVisible()
    await expect.element(panel).not.toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Open conciv chat'}))
    await pressSettings(user)
    await user.click(await screen.findByRole('tab', {name: 'Shortcuts'}))
    await user.click(await screen.findByRole('button', {name: 'Clear Quick terminal'}))
    expect(await screen.findByText('Add shortcut')).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Clear Quick terminal'})).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', {name: 'Quick terminal'}))
    expect(await screen.findByRole('button', {name: 'Quick terminal', pressed: true})).toBeVisible()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', {name: 'Quick terminal', pressed: false})).toBeVisible()
    expect(screen.getByRole('tab', {name: 'Shortcuts', selected: true})).toBeVisible()

    await user.click(screen.getByRole('button', {name: 'Quick terminal'}))
    await user.keyboard('{Control>}k{/Control}')
    expect(await screen.findByText(/(Ctrl\+K|⌃ K) is also/)).toMatchTextContent(
      /^(Ctrl\+K|⌃ K) is also Open or close conciv\. Saving moves it here\./,
    )
    await user.click(screen.getByRole('button', {name: 'Save'}))
    expect(await screen.findByRole('button', {name: 'Clear Quick terminal'})).toBeVisible()
    expect(screen.queryByRole('button', {name: 'Clear Open or close conciv'})).not.toBeInTheDocument()
    expect(screen.getByText('Add shortcut')).toBeVisible()
    expect(screen.getByText(/^(Ctrl|Control)\+K$/)).toBeVisible()

    expect(screen.getByRole('heading', {name: 'General'})).toBeVisible()
    expect(screen.getByRole('heading', {name: 'Quick terminal'})).toBeVisible()
    expect(screen.getByRole('heading', {name: 'Launcher'})).toBeVisible()
    expect(screen.getByRole('heading', {name: 'Panel size'})).toBeVisible()
    const cancelDrag = screen.getByRole('group', {name: 'Cancel a drag'})
    expect(within(cancelDrag).getByText('Escape')).toBeVisible()
    expect(within(cancelDrag).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText(/^(Alt|Option)\+M$/)).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Magnet mode'}))
    await user.keyboard('{Alt>}j{/Alt}')
    expect(await screen.findByText(/^(Alt|Option)\+J$/)).toBeVisible()
    expect(screen.queryByText(/^(Alt|Option)\+M$/)).not.toBeInTheDocument()

    await pressSettings(user, 'page')
    await user.click(await screen.findByRole('button', {name: 'Minimize conciv chat'}))
    await user.keyboard('{Alt>}j{/Alt}')
    const launcher = await screen.findByRole('button', {name: 'Open conciv chat'})
    await browserInput.pointer([
      {target: launcher, keys: '[MouseLeft>]'},
      {coords: {x: 640, y: 400}},
      {keys: '[/MouseLeft]'},
    ])
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the launcher is the thing under the corner the drag left it in, which only hit testing can ask
    expect(document.elementFromPoint(42, 42)?.closest('button')).toBe(launcher)
  })

  test('a page that turns the quick terminal off locks its shortcut rows', async () => {
    const user = userEvent.setup()
    await mountShell({engine: shellEngine(), settings: {quickTerminal: false}})
    await pressSettings(user)
    await user.click(await screen.findByRole('tab', {name: 'Shortcuts'}))

    expect(
      await screen.findAllByText('The quick terminal is turned off in conciv({quickTerminal: false}).'),
    ).toHaveLength(2)
    expect(screen.getByRole('button', {name: /^Quick terminal/})).toBeDisabled()
    expect(screen.getByRole('button', {name: 'Open or close conciv'})).toBeEnabled()
  })
})
