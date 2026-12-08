import {describe, expect, test as baseTest} from 'vitest'
import {cdp, page, userEvent} from 'vitest/browser'
import {widgetErrors} from '@conciv/errors'
import {OpaqueEngine} from '@internal/frontend-app-api'
import pagePlugin from '@internal/plugin-page'
import {createFakeEngine, FakeLLM, type FakeEngine} from '@internal/test-utils'
import {
  EngineDefinition,
  GrabDefinition,
  PanelDefinition,
  createConciv,
  mountConciv,
  type ConcivHandle,
} from '../../src/mount.js'

describe('the host page drives the widget through its handle', () => {
  const test = baseTest.extend<{
    element: HTMLElement
    otherElement: HTMLElement
    handles: ConcivHandle[]
    engine: FakeEngine
  }>({
    element: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    otherElement: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    handles: async ({task: _task}, use) => {
      const handles: ConcivHandle[] = []
      await use(handles)
      for (const handle of handles) handle.unmount()
    },
    engine: async ({task: _task}, use) => {
      const engine = createFakeEngine()
      await use(engine)
      await engine.dispose()
    },
  })

  test('a call before mount fails NOT_MOUNTED, an open sent while the widget mounts opens it once it is ready, the panel closes and toggles, a second widget on the page, bound to no engine, stays closed and rejects a rebind with NO_ENGINE_TO_REBIND, a rebind waits for the other engine token, a call waiting at unmount fails UNMOUNTED, and a remount in the same tab reopens its last screen', async ({
    element,
    otherElement,
    engine,
    handles,
  }) => {
    await expect(createConciv({id: 'not valid!'}).mount(element)).rejects.toMatchObject({code: 'widget.INVALID_ID'})
    const bound: {token: () => Promise<string>} = {token: () => Promise.resolve(crypto.randomUUID())}
    const handle = createConciv({
      id: 'host',
      apiBase: 'http://127.0.0.1:9',
      engineToken: () => bound.token(),
      timings: {engine: {callDeadlineMs: 100}},
    })
    handles.push(handle)
    const panel = handle.rpc(PanelDefinition)

    await expect(panel.open()).rejects.toMatchObject({code: 'widget.NOT_MOUNTED'})

    const mounting = handle.mount(element)
    const opening = panel.open()
    await mounting
    await opening
    const openPanel = page.getByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(openPanel).toBeVisible()
    const dialog = openPanel.element()
    const launcher = page.elementLocator(element).getByRole('button', {name: 'Open conciv chat'})
    await panel.close()
    await expect.element(dialog).not.toBeVisible()
    await expect.element(launcher).toBeVisible()
    await panel.toggle()
    await expect.element(dialog).toBeVisible()
    await panel.toggle()
    await expect.element(dialog).not.toBeVisible()

    const other = createConciv({plugins: [[{id: 'servers-mode-host'}, {}]], settings: {quickTerminal: false}})
    handles.push(other)
    await other.mount(otherElement)
    await expect(other.rpc(PanelDefinition).quickTerminal.open()).rejects.toMatchObject({
      code: 'widget.QUICK_TERMINAL_OFF',
    })
    await expect(other.rpc(EngineDefinition).rebind({apiBase: 'http://127.0.0.1:10'})).rejects.toMatchObject({
      name: 'EvlogError',
      code: 'widget.NO_ENGINE_TO_REBIND',
      message: widgetErrors.NO_ENGINE_TO_REBIND().message,
    })
    await panel.open()
    await expect.element(dialog).toBeVisible()
    await expect
      .element(page.elementLocator(otherElement).getByRole('button', {name: 'Open conciv chat'}))
      .toBeVisible()
    await expect.element(page.elementLocator(otherElement).getByRole('dialog')).not.toBeInTheDocument()
    other.unmount()
    await panel.close()

    const asked = Promise.withResolvers<void>()
    const nextToken = Promise.withResolvers<string>()
    bound.token = () => {
      asked.resolve()
      return nextToken.promise
    }
    const rebinding = handle.rpc(EngineDefinition).rebind({apiBase: 'http://127.0.0.1:10'})
    expect(await Promise.race([rebinding.then(() => 'rebound'), asked.promise.then(() => 'asked for a token')])).toBe(
      'asked for a token',
    )
    nextToken.resolve(crypto.randomUUID())
    await rebinding
    await panel.open()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()

    handle.unmount()
    await expect.element(launcher).not.toBeInTheDocument()
    const remounting = handle.mount(element)
    const waiting = panel.toggle()
    handle.unmount()
    await expect(waiting).rejects.toMatchObject({code: 'widget.UNMOUNTED'})
    await remounting
    const trusted = createConciv({
      id: 'host',
      engine: OpaqueEngine.createInstance('v1', {connection: engine.connection, apiBase: engine.apiBase}),
    })
    handles.push(trusted)
    await trusted.mount(element)
    const trustedPanel = trusted.rpc(PanelDefinition)
    await trustedPanel.open()
    await expect.element(openPanel).toBeVisible()
    const quickTerminal = page.getByRole('dialog', {name: 'conciv quick terminal'})
    await trustedPanel.quickTerminal.open()
    await expect.element(quickTerminal).toBeVisible()
    await trustedPanel.quickTerminal.open()
    await expect.element(quickTerminal).toBeVisible()
    await trustedPanel.quickTerminal.close()
    await expect.element(quickTerminal).not.toBeInTheDocument()
    await expect.element(openPanel).toBeVisible()
    await trustedPanel.quickTerminal.toggle()
    await expect.element(quickTerminal).toBeVisible()
    await trustedPanel.quickTerminal.toggle()
    await expect.element(quickTerminal).not.toBeInTheDocument()
    await expect.element(openPanel).toBeVisible()
    trusted.unmount()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()
    await trusted.mount(element)
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
  })
})

describe('the script tag mounts one widget', () => {
  const test = baseTest.extend<{apiBaseTag: HTMLMetaElement}>({
    apiBaseTag: async ({task: _task}, use) => {
      const tag = Object.assign(document.createElement('meta'), {name: 'conciv-api-base'})
      document.head.append(tag)
      await use(tag)
      tag.remove()
      for (const root of document.querySelectorAll('[data-conciv-script-root]')) root.remove()
    },
  })

  test('a second mountConciv call keeps the one widget the first call mounted', async ({apiBaseTag}) => {
    apiBaseTag.content = 'http://127.0.0.1:9'

    await mountConciv()
    await mountConciv()

    await expect.element(page.getByRole('button', {name: 'Open conciv chat'})).toBeVisible()
  })
})

describe('the host page hands the widget an engine', () => {
  const test = baseTest.extend<{element: HTMLElement; engine: FakeEngine; sockets: string[]}>({
    element: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    engine: async ({task: _task}, use) => {
      const engine = createFakeEngine()
      await use(engine)
      engine.dispose()
    },
    sockets: async ({task: _task}, use) => {
      const session = cdp()
      const sockets: string[] = []
      const created = (event: {url: string}) => sockets.push(event.url)
      await session.send('Network.enable')
      session.on('Network.webSocketCreated', created)
      await use(sockets)
      session.off('Network.webSocketCreated', created)
      await session.send('Network.disable')
    },
  })

  test('the widget answers through the engine it was given and opens no socket', async ({element, engine, sockets}) => {
    engine.reply(FakeLLM.text('The engine you gave me answered.'))
    const handle = createConciv({
      engine: OpaqueEngine.createInstance('v1', {connection: engine.connection, apiBase: engine.apiBase}),
    })
    await handle.mount(element)
    await handle.rpc(PanelDefinition).open()

    await userEvent.fill(page.getByRole('textbox', {name: 'Message the conciv agent'}), 'Who answers')
    await userEvent.click(page.getByRole('button', {name: 'Send message'}))

    await expect.element(page.getByText('The engine you gave me answered.')).toBeVisible()
    expect(sockets.filter((url) => new URL(url).host === new URL(engine.apiBase).host)).toEqual([])
    handle.unmount()
  })

  test('an engine a host builds itself, copying the public shape, is refused and mounts nothing', async ({element}) => {
    const forged = createConciv({engine: {$$type: '@conciv/Engine'}})

    await expect(forged.mount(element)).rejects.toMatchObject({
      code: 'widget.MOUNT_FAILED',
      cause: {code: 'widget.OPAQUE_WRONG_VERSION'},
    })
    await expect
      .element(page.elementLocator(element).getByRole('button', {name: 'Open conciv chat'}))
      .not.toBeInTheDocument()
  })
})

describe('a host picks a page element', () => {
  const test = baseTest.extend<{
    element: HTMLElement
    heading: HTMLHeadingElement
    engines: FakeEngine[]
    handles: ConcivHandle[]
  }>({
    element: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    heading: async ({task: _task}, use) => {
      const main = document.createElement('main')
      const heading = document.createElement('h1')
      heading.textContent = 'Plant shop'
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = 'Host focus'
      main.append(heading, button)
      document.body.append(main)
      await use(heading)
      main.remove()
    },
    engines: async ({task: _task}, use) => {
      const engines: FakeEngine[] = []
      await use(engines)
      for (const engine of engines) await engine.dispose()
    },
    handles: async ({task: _task}, use) => {
      const handles: ConcivHandle[] = []
      await use(handles)
      for (const handle of handles) handle.unmount()
    },
  })

  test('pickElement pins the heading note in the composer without taking focus, and rejects NOTHING_PICKED without the page plugin', async ({
    element,
    heading,
    engines,
    handles,
  }) => {
    const withPage = createFakeEngine({plugins: [pagePlugin]})
    engines.push(withPage)
    const conciv = createConciv({
      engine: OpaqueEngine.createInstance('v1', {connection: withPage.connection, apiBase: withPage.apiBase}),
    })
    handles.push(conciv)
    await conciv.mount(element)
    await conciv.rpc(PanelDefinition).open()
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await userEvent.click(page.getByRole('button', {name: 'More composer actions'}))
    await expect.element(page.getByRole('menuitem', {name: 'Select an element from the page'})).toBeVisible()
    await userEvent.keyboard('{Escape}')
    const hostButton = page.getByRole('button', {name: 'Host focus'})
    await userEvent.click(hostButton)
    await expect.element(hostButton).toHaveFocus()

    await conciv.rpc(GrabDefinition).pickElement(heading)

    const notes = page.getByRole('list', {name: 'Notes'})
    await expect.element(notes.getByRole('button', {name: 'Open grabbed element'})).toBeVisible()
    await expect.element(hostButton).toHaveFocus()
    await userEvent.click(notes.getByRole('button', {name: 'Open grabbed element'}))
    await userEvent.click(page.getByRole('button', {name: 'What the agent sees'}))
    await expect.element(page.getByText('<h1>Plant shop</h1>')).toBeVisible()
    conciv.unmount()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()

    const withoutPage = createFakeEngine()
    engines.push(withoutPage)
    const bare = createConciv({
      engine: OpaqueEngine.createInstance('v1', {connection: withoutPage.connection, apiBase: withoutPage.apiBase}),
    })
    handles.push(bare)
    await bare.mount(element)
    await bare.rpc(PanelDefinition).open()
    await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
    await expect(bare.rpc(GrabDefinition).pickElement(heading)).rejects.toMatchObject({
      name: 'EvlogError',
      code: 'widget.NOTHING_PICKED',
      message: widgetErrors.NOTHING_PICKED().message,
    })
  })
})

describe('a host docks the widget in a sized container', () => {
  const test = baseTest.extend<{
    container: HTMLDivElement
    engine: FakeEngine
    handles: ConcivHandle[]
  }>({
    container: async ({task: _task}, use) => {
      const container = document.createElement('div')
      container.style.width = '380px'
      container.style.height = '480px'
      document.body.appendChild(container)
      await use(container)
      container.remove()
    },
    engine: async ({task: _task}, use) => {
      const engine = createFakeEngine()
      await use(engine)
      await engine.dispose()
    },
    handles: async ({task: _task}, use) => {
      const handles: ConcivHandle[] = []
      await use(handles)
      for (const handle of handles) handle.unmount()
    },
  })

  test('the docked panel fills the plain block container it mounts into', async ({container, engine, handles}) => {
    const handle = createConciv({
      engine: OpaqueEngine.createInstance('v1', {connection: engine.connection, apiBase: engine.apiBase}),
      settings: {surface: 'dock', launcher: false},
    })
    handles.push(handle)
    await handle.mount(container)
    await handle.rpc(PanelDefinition).open()

    const dialog = page.elementLocator(container).getByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(dialog).toBeVisible()
    const boxRect = container.getBoundingClientRect()
    const panelRect = dialog.element().getBoundingClientRect()
    expect(Math.round(panelRect.width)).toBe(Math.round(boxRect.width))
    expect(Math.round(panelRect.height)).toBe(Math.round(boxRect.height))
  })
})
