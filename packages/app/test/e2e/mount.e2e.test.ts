import {describe, expect, onTestFinished, test as baseTest, vi} from 'vitest'
import {cdp, page, userEvent} from 'vitest/browser'
import {widgetErrors} from '@conciv/errors'
import {mountWidget, openBrowserDraftStore} from '@internal/frontend-defaults'
import {createFakeEngine, FakeLLM, type FakeEngine} from '@internal/test-utils'
import {Layer} from 'effect'
import {makeEngineRpcClient} from '@conciv/client'
import {Command, createScopedRuntime, Log, Plugin} from '@conciv/frontend-plugin-api'
import {compose} from '@conciv/frontend-plugin-api/host'
import {EngineDefinition, PanelDefinition, createConciv, mountConciv, type PluginEntry} from '../../src/mount.js'
import {builtins} from '../../src/widget.js'
import {givenEngine} from '../utils/given-engine.js'

describe('the host page drives the widget through its handle', () => {
  const test = baseTest.extend<{
    element: HTMLElement
    otherElement: HTMLElement
    handles: Array<{unmount: () => void}>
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
      const handles: Array<{unmount: () => void}> = []
      await use(handles)
      for (const handle of handles) handle.unmount()
    },
    engine: async ({task: _task}, use) => {
      const engine = createFakeEngine()
      await use(engine)
      engine.dispose()
    },
  })

  test('a call before mount fails NOT_MOUNTED, an open sent while the widget mounts opens it once it is ready, a second widget on the page, bound to no engine, stays closed and rejects a rebind with NO_ENGINE_TO_REBIND, a call waiting at unmount fails UNMOUNTED, the panel closes and toggles, a rebind waits for the other engine token, and a remount in the same tab reopens its last screen', async ({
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
    const launcher = page.elementLocator(element).getByRole('button', {name: 'Open conciv chat'})

    const other = createConciv({plugins: [[{id: 'servers-mode-host'}, {}]]})
    handles.push(other)
    await other.mount(otherElement)
    await expect(other.rpc(EngineDefinition).rebind({apiBase: 'http://127.0.0.1:10'})).rejects.toMatchObject({
      name: 'EvlogError',
      code: 'widget.NO_ENGINE_TO_REBIND',
      message: widgetErrors.NO_ENGINE_TO_REBIND().message,
    })
    await panel.open()
    await expect.element(openPanel).toBeVisible()
    await expect
      .element(page.elementLocator(otherElement).getByRole('button', {name: 'Open conciv chat'}))
      .toBeVisible()
    await expect.element(page.elementLocator(otherElement).getByRole('dialog')).not.toBeInTheDocument()
    other.unmount()

    handle.unmount()
    await expect.element(launcher).not.toBeInTheDocument()
    const remounting = handle.mount(element)
    const waiting = panel.toggle()
    handle.unmount()
    await expect(waiting).rejects.toMatchObject({code: 'widget.UNMOUNTED'})
    await remounting

    const fast = mountWidget(
      {page: element},
      {
        engine: {kind: 'browser', apiBase: 'http://127.0.0.1:9', tokenSource: () => bound.token()},
        navigation: {widget: 'host', tab: 'claim'},
        builtins,
        draftStore: openBrowserDraftStore,
        timings: {engine: {callDeadlineMs: 100}},
      },
    )
    handles.push(fast)
    const parts = await fast.parts
    await parts.panel.open()
    await expect.element(openPanel).toBeVisible()
    const dialog = openPanel.element()
    await parts.panel.close()
    await expect.element(dialog).not.toBeVisible()
    await expect.element(launcher).toBeVisible()
    await parts.panel.toggle()
    await expect.element(dialog).toBeVisible()
    await parts.panel.toggle()
    await expect.element(dialog).not.toBeVisible()

    const asked = Promise.withResolvers<void>()
    const nextToken = Promise.withResolvers<string>()
    bound.token = () => {
      asked.resolve()
      return nextToken.promise
    }
    const rebinding = parts.engine.rebind({apiBase: 'http://127.0.0.1:10'})
    expect(await Promise.race([rebinding.then(() => 'rebound'), asked.promise.then(() => 'asked for a token')])).toBe(
      'asked for a token',
    )
    nextToken.resolve(crypto.randomUUID())
    await rebinding
    await parts.panel.open()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    fast.unmount()

    const trustedOptions = givenEngine(engine, {navigation: {widget: 'host', tab: 'claim'}})
    const trusted = mountWidget({page: element}, trustedOptions)
    handles.push(trusted)
    await (await trusted.parts).panel.open()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
    trusted.unmount()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).not.toBeInTheDocument()
    handles.push(mountWidget({page: element}, trustedOptions))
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

  test("the widget answers through the engine it was given and opens no socket, and two widgets on the page each send their plugin's lines, plain and from its runtime, to their own engine only, also after the other one unmounts, and a line its engine never took or logged after its widget unmounted reaches the page console", async ({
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
            ctx.log.error({message: 'a note from the plugin', action: 'note', widget})
            void runtime.runPromise(Log.error('a note from its runtime', {action: 'note', widget}))
          },
        })
      }
      return compose({notes: {...Plugin.define({setup}), windowEntry: async () => ({default: setup})}}).map(
        (entry): PluginEntry => [entry, {}],
      )
    }

    function noteTail(engine: FakeEngine) {
      return makeEngineRpcClient(() => engine.connect()).logs.tail({source: 'client', where: 'data.action == "note"'})
    }

    async function nextNotes(tail: Awaited<ReturnType<typeof noteTail>>) {
      const first = await tail.next()
      const second = await tail.next()
      return [first.value, second.value]
    }

    function matchNotes(widget: string) {
      return expect.arrayContaining([
        expect.objectContaining({message: 'a note from the plugin', data: expect.objectContaining({widget})}),
        expect.objectContaining({message: 'a note from its runtime', data: expect.objectContaining({widget})}),
      ])
    }

    async function runNote(host: HTMLElement) {
      await userEvent.type(page.elementLocator(host).getByRole('textbox', {name: 'Message the conciv agent'}), '/note')
      await expect.element(page.elementLocator(host).getByRole('option', {name: '/note'})).toBeVisible()
      await userEvent.keyboard('{Enter}')
    }

    engine.reply(FakeLLM.text('The engine you gave me answered.'))
    const handle = mountWidget(
      {page: element},
      givenEngine(engine, {navigation: {widget: undefined}, plugins: notesPlugin('first')}),
    )
    await (await handle.parts).panel.open()

    await userEvent.fill(page.getByRole('textbox', {name: 'Message the conciv agent'}), 'Who answers')
    await userEvent.click(page.getByRole('button', {name: 'Send message'}))

    await expect.element(page.getByText('The engine you gave me answered.')).toBeVisible()
    expect(sockets.filter((url) => new URL(url).host === new URL(engine.apiBase).host)).toEqual([])

    const firstNotes = await noteTail(engine)
    const otherNotes = await noteTail(otherEngine)
    await runNote(element)
    expect(await nextNotes(firstNotes)).toEqual(matchNotes('first'))

    const other = mountWidget(
      {page: otherElement},
      givenEngine(otherEngine, {navigation: {widget: undefined}, plugins: notesPlugin('second')}),
    )
    await (await other.parts).panel.open()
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
    widgetLogs.get('second')?.error({message: 'a note its engine never took', action: 'note', widget: 'second'})
    other.unmount()
    await expect.poll(() => printedNote('a note its engine never took')).toBe(true)
    widgetLogs.get('second')?.error({message: 'a note after its widget unmounted', action: 'note', widget: 'second'})
    expect(printedNote('a note after its widget unmounted')).toBe(true)
    await runNote(element)
    expect(await nextNotes(firstNotes)).toEqual(matchNotes('first'))
    handle.unmount()
  })
})
