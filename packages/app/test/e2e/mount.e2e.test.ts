import {describe, expect, onTestFinished, test as baseTest, vi} from 'vitest'
import {cdp, page, userEvent} from 'vitest/browser'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createFakeEngine, FakeLLM, type FakeEngine} from '@internal/test-utils'
import {Layer} from 'effect'
import {makeEngineRpcClient} from '@conciv/client'
import {Command, createScopedRuntime, Log, Plugin} from '@conciv/frontend-plugin-api'
import {compose} from '@conciv/frontend-plugin-api/host'
import {PANEL_EVENT, type WidgetPanelCommand} from '@conciv/types/event-bus'
import {mountConciv, type MountedConciv, type PluginEntry} from '../../src/mount.js'

describe('the host page drives the widget through its handle', () => {
  const HOST_SCROLL = 500

  const test = baseTest.extend<{
    element: HTMLElement
    otherElement: HTMLElement
    hostButton: HTMLElement
    mounts: MountedConciv[]
    engine: FakeEngine
    scrolledHostPage: number
  }>({
    hostButton: async ({task: _task}, use) => {
      const button = document.createElement('button')
      button.textContent = 'Host A'
      button.style.cssText = 'position:fixed;top:0;left:0'
      document.body.append(button)
      await use(button)
      button.remove()
    },
    scrolledHostPage: async ({task: _task}, use) => {
      const tall = document.createElement('div')
      tall.style.height = '4000px'
      document.body.append(tall)
      window.scrollTo(0, HOST_SCROLL)
      await use(window.scrollY)
      tall.remove()
      window.scrollTo(0, 0)
    },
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
    mounts: async ({task: _task}, use) => {
      const mounts: MountedConciv[] = []
      await use(mounts)
      for (const mounted of mounts) mounted.unmount()
    },
    engine: async ({task: _task}, use) => {
      const engine = createFakeEngine()
      await use(engine)
      engine.dispose()
    },
  })

  test('an invalid id throws at the call, a widget unmounted before it loads never renders, an open sent while the widget mounts opens it once it is ready, the panel closes and toggles, a second widget on the page, named like the first but for case and bound to no engine, stays closed, a remount in the same tab reopens its last screen, a close the widget answers once it is gone moves no focus on the host page, and the host page keeps its scroll and its scroll restoration through every mount', async ({
    element,
    otherElement,
    hostButton,
    engine,
    mounts,
    scrolledHostPage,
  }) => {
    const sendPanel = (target: HTMLElement, command: WidgetPanelCommand) =>
      target.dispatchEvent(new CustomEvent(PANEL_EVENT, {detail: command}))
    expect(() => mountConciv(element, {id: 'not valid!'})).toThrow(expect.objectContaining({code: 'widget.INVALID_ID'}))
    mountConciv(otherElement, {plugins: [[{id: 'servers-mode-host'}, {}]]}).unmount()
    const mounted = mountConciv(element, {
      id: 'host',
      apiBase: 'http://127.0.0.1:9',
      engineToken: () => Promise.resolve(crypto.randomUUID()),
      timings: {engine: {callDeadlineMs: 100}},
    })
    mounts.push(mounted)

    sendPanel(element, 'open')
    const openPanel = page.getByRole('dialog', {name: 'conciv chat agent'})
    await expect.element(openPanel).toBeVisible()
    await expect.element(page.elementLocator(otherElement)).toBeEmptyDOMElement()
    const dialog = openPanel.element()
    const launcher = page.elementLocator(element).getByRole('button', {name: 'Open conciv chat'})
    sendPanel(element, 'close')
    await expect.element(dialog).not.toBeVisible()
    await expect.element(launcher).toBeVisible()
    sendPanel(element, 'toggle')
    await expect.element(dialog).toBeVisible()
    sendPanel(element, 'toggle')
    await expect.element(dialog).not.toBeVisible()

    const other = mountConciv(otherElement, {id: 'Host', plugins: [[{id: 'servers-mode-host'}, {}]]})
    mounts.push(other)
    sendPanel(element, 'open')
    await expect.element(dialog).toBeVisible()
    await expect
      .element(page.elementLocator(otherElement).getByRole('button', {name: 'Open conciv chat'}))
      .toBeVisible()
    await expect.element(page.elementLocator(otherElement).getByRole('dialog')).not.toBeInTheDocument()
    other.unmount()
    sendPanel(element, 'close')
    await expect.element(dialog).not.toBeVisible()

    hostButton.focus({preventScroll: true})
    sendPanel(element, 'open')
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()

    sendPanel(element, 'close')
    mounted.unmount()
    hostButton.blur()
    await expect.element(launcher).not.toBeInTheDocument()
    await new Promise((frame) => requestAnimationFrame(frame))
    expect(hostButton).not.toHaveFocus()
    const trustedInit = {
      id: 'host',
      engine: OpaqueEngine.createInstance('v1', {connect: (page) => engine.connect({page}), apiBase: engine.apiBase}),
    }
    const trusted = mountConciv(element, trustedInit)
    mounts.push(trusted)
    sendPanel(element, 'open')
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    trusted.unmount()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()
    mounts.push(mountConciv(element, trustedInit))
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()

    expect(history.scrollRestoration).toBe('auto')
    expect(window.scrollY).toBe(scrolledHostPage)
  })
})

describe('the host page hands the widget an engine', () => {
  const test = baseTest.extend<{
    element: HTMLElement
    otherElement: HTMLElement
    engine: FakeEngine
    otherEngine: FakeEngine
    sockets: string[]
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
    engine: async ({task: _task}, use) => {
      const engine = createFakeEngine()
      await use(engine)
      engine.dispose()
    },
    otherEngine: async ({task: _task}, use) => {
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

  test("the widget answers through the engine it was given and opens no socket, and two widgets on the page each send their plugin's lines, plain and from its runtime, to their own engine only, also after the other one unmounts, a line its engine never took or logged after its widget unmounted reaches the page console, and the page's style tags stay until the last widget unmounts", async ({
    element,
    otherElement,
    engine,
    otherEngine,
    sockets,
  }) => {
    const widgetLogs = new Map<string, Parameters<Plugin.Setup>[0]['log']>()

    function notesPlugin(widget: string): PluginEntry[] {
      const setup: Plugin.Setup = (ctx) => {
        widgetLogs.set(widget, ctx.log)
        const {runtime} = createScopedRuntime(Layer.empty)
        ctx.add(Command, {
          id: 'note',
          title: 'Note',
          description: 'Log a note',
          slash: {name: 'note'},
          run: () => {
            ctx.log.error({message: 'a note from the plugin', action: 'note', from: widget})
            void runtime.runPromise(Log.error('a note from its runtime', {action: 'note', from: widget}))
          },
        })
      }
      return compose({notes: {...Plugin.define({setup}), windowEntry: async () => ({default: setup})}}).map(
        (entry): PluginEntry => [entry, {}],
      )
    }

    function pageStyleTags() {
      return ['selection', 'fonts', 'properties'].filter((tag) => document.querySelector(`style[data-conciv-${tag}]`))
    }

    function noteTail(engine: FakeEngine) {
      return makeEngineRpcClient(() => engine.connect()).logs.tail({source: 'client', where: 'data.action == "note"'})
    }

    async function nextNotes(tail: Awaited<ReturnType<typeof noteTail>>) {
      const first = await tail.next()
      const second = await tail.next()
      return [first.value, second.value]
    }

    function matchNotes(from: string) {
      const stamped = {from, widget: expect.stringMatching(/^widget_/), browserTab: expect.stringMatching(/^tab_/)}
      return expect.arrayContaining([
        expect.objectContaining({message: 'a note from the plugin', data: expect.objectContaining(stamped)}),
        expect.objectContaining({message: 'a note from its runtime', data: expect.objectContaining(stamped)}),
      ])
    }

    async function runNote(host: HTMLElement) {
      await userEvent.type(page.elementLocator(host).getByRole('textbox', {name: 'Message the conciv agent'}), '/note')
      await expect.element(page.elementLocator(host).getByRole('option', {name: '/note'})).toBeVisible()
      await userEvent.keyboard('{Enter}')
    }

    const sendPanel = (target: HTMLElement, command: WidgetPanelCommand) =>
      target.dispatchEvent(new CustomEvent(PANEL_EVENT, {detail: command}))
    engine.reply(FakeLLM.text('The engine you gave me answered.'))
    const mounted = mountConciv(element, {
      engine: OpaqueEngine.createInstance('v1', {connect: (page) => engine.connect({page}), apiBase: engine.apiBase}),
      plugins: notesPlugin('first'),
    })
    sendPanel(element, 'open')

    await userEvent.fill(page.getByRole('textbox', {name: 'Message the conciv agent'}), 'Who answers')
    await userEvent.click(page.getByRole('button', {name: 'Send message'}))

    await expect.element(page.getByText('The engine you gave me answered.')).toBeVisible()
    expect(sockets.filter((url) => new URL(url).host === new URL(engine.apiBase).host)).toEqual([])

    const firstNotes = await noteTail(engine)
    const otherNotes = await noteTail(otherEngine)
    await runNote(element)
    expect(await nextNotes(firstNotes)).toEqual(matchNotes('first'))

    const other = mountConciv(otherElement, {
      engine: OpaqueEngine.createInstance('v1', {
        connect: (page) => otherEngine.connect({page}),
        apiBase: otherEngine.apiBase,
      }),
      plugins: notesPlugin('second'),
    })
    sendPanel(otherElement, 'open')
    await runNote(otherElement)
    expect(await nextNotes(otherNotes)).toEqual(matchNotes('second'))

    await runNote(element)
    expect(await nextNotes(firstNotes)).toEqual(matchNotes('first'))
    await runNote(otherElement)
    expect(await nextNotes(otherNotes)).toEqual(matchNotes('second'))

    const printed = vi.spyOn(console, 'error')
    onTestFinished(() => printed.mockRestore())
    const printedNote = (message: string) =>
      printed.mock.calls.some((args) =>
        args.some((arg) => typeof arg === 'object' && arg !== null && 'message' in arg && arg.message === message),
      )
    widgetLogs.get('second')?.error({message: 'a note its engine never took', action: 'note', from: 'second'})
    other.unmount()
    expect(pageStyleTags()).toEqual(['selection', 'fonts', 'properties'])
    await expect.poll(() => printedNote('a note its engine never took')).toBe(true)
    widgetLogs.get('second')?.error({message: 'a note after its widget unmounted', action: 'note', from: 'second'})
    expect(printedNote('a note after its widget unmounted')).toBe(true)
    await runNote(element)
    expect(await nextNotes(firstNotes)).toEqual(matchNotes('first'))
    mounted.unmount()
    expect(pageStyleTags()).toEqual([])
    expect(document.querySelector('[data-conciv-root]')).toBeNull()
    expect(document.documentElement.hasAttribute('data-conciv-selecting')).toBe(false)
  })

  test('an engine a host builds itself, copying the public shape, is refused, reported and mounts nothing, and leaves nothing listening on the element', async ({
    element,
  }) => {
    const reported: unknown[] = []
    const firstReport = Promise.withResolvers<void>()
    const report = (event: ErrorEvent) => {
      reported.push(event.error)
      firstReport.resolve()
    }
    window.addEventListener('error', report)
    onTestFinished(() => window.removeEventListener('error', report))
    const forged = mountConciv(element, {engine: {$$type: '@conciv/Engine'}})

    await firstReport.promise
    await expect
      .element(page.elementLocator(element).getByRole('button', {name: 'Open conciv chat'}))
      .not.toBeInTheDocument()
    await expect.element(page.elementLocator(element)).toBeEmptyDOMElement()
    element.dispatchEvent(new CustomEvent(PANEL_EVENT, {detail: 'open'}))
    await expect.element(page.elementLocator(element).getByRole('dialog')).not.toBeInTheDocument()
    expect(reported).toEqual([
      expect.objectContaining({
        code: 'widget.MOUNT_FAILED',
        cause: expect.objectContaining({code: 'widget.OPAQUE_WRONG_VERSION'}),
      }),
    ])
    forged.unmount()
  })
})
