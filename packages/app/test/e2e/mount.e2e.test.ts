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
    mounts: MountedConciv[]
    engine: FakeEngine
    scrolledHostPage: number
  }>({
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

  test('an invalid id throws at the call, a widget unmounted before it loads never renders, an open sent while the widget mounts opens it once it is ready, the panel closes and toggles, a second widget on the page, named like the first but for case and bound to no engine, stays closed, a remount in the same tab reopens its last screen, and the host page keeps its scroll and its scroll restoration through every mount', async ({
    element,
    otherElement,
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

    sendPanel(element, 'open')
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()

    mounted.unmount()
    await expect.element(launcher).not.toBeInTheDocument()
    const trustedInit = {
      id: 'host',
      engine: OpaqueEngine.createInstance('v1', {
        connect: (source) => engine.connect({page: source}),
        apiBase: engine.apiBase,
      }),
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

    function noteTail(fake: FakeEngine) {
      return makeEngineRpcClient(() => fake.connect()).logs.tail({source: 'client', where: 'data.action == "note"'})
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
      engine: OpaqueEngine.createInstance('v1', {
        connect: (source) => engine.connect({page: source}),
        apiBase: engine.apiBase,
      }),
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
        connect: (source) => otherEngine.connect({page: source}),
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

describe('the host page mounts and unmounts the widget again and again', () => {
  const WARMUP_CYCLES = 3
  const FEW_CYCLES = 2
  const MANY_CYCLES = 10
  const COLLECTIONS = 3
  const SETTLE_MS = 150
  const ALLOWED_HEAP_KB = {launched: 400, opened: 800, drafted: 1200}
  const ONE_PANEL_BEHIND = {nodes: 500, listeners: 180, heapKB: 4000}
  const TWO_PANELS_BEHIND = {nodes: 950, listeners: 340, heapKB: 4000}
  const WIDGETS_A_PAGE_MAY_KEEP = 5
  const DRAFT = 'Half-written question'
  const DIRTYING_KEYSTROKE = 'H'
  const KEPT = {id: 'ses_kept', title: 'Kept'}
  const LAUNCHER = 'Open conciv chat'
  const COMPOSER = 'Message the conciv agent'
  const FORM_LISTENERS = /^form-devtools:/

  type Reading = {nodes: number; listeners: number; heapKB: number}

  const test = baseTest.extend<{element: HTMLElement; engine: FakeEngine}>({
    element: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    engine: async ({task: _task}, use) => {
      const engine = createFakeEngine({sessions: [KEPT]})
      await use(engine)
      engine.dispose()
    },
  })

  const journeyIn = (element: HTMLElement, engine: FakeEngine) => {
    const session = cdp()
    const sendPanel = (command: WidgetPanelCommand) =>
      element.dispatchEvent(new CustomEvent(PANEL_EVENT, {detail: command}))

    const inWidget = (label: string): HTMLElement | undefined => {
      const found = element.querySelector('[data-conciv-root]')?.shadowRoot?.querySelector(`[aria-label="${label}"]`)
      return found instanceof HTMLElement ? found : undefined
    }
    const shown = (label: string) => expect.poll(() => Boolean(inWidget(label))).toBe(true)

    const read = async (): Promise<Reading> => {
      for (let collection = 0; collection < COLLECTIONS; collection += 1) {
        await session.send('HeapProfiler.collectGarbage')
        await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
      }
      const counters = await session.send('Memory.getDOMCounters')
      const heap = await session.send('Runtime.getHeapUsage')
      return {nodes: counters.nodes, listeners: counters.jsEventListeners, heapKB: Math.round(heap.usedSize / 1024)}
    }

    const perCycle = (before: Reading, after: Reading, cycles: number): Reading => ({
      nodes: (after.nodes - before.nodes) / cycles,
      listeners: (after.listeners - before.listeners) / cycles,
      heapKB: (after.heapKB - before.heapKB) / cycles,
    })

    const overAll = (before: Reading, after: Reading): Reading => perCycle(before, after, 1)

    const growth = async (cycle: () => Promise<void>) => {
      for (let warm = 0; warm < WARMUP_CYCLES; warm += 1) await cycle()
      const start = await read()
      for (let few = 0; few < FEW_CYCLES; few += 1) await cycle()
      const afterFew = await read()
      for (let many = 0; many < MANY_CYCLES; many += 1) await cycle()
      const afterMany = await read()
      return {
        few: perCycle(start, afterFew, FEW_CYCLES),
        many: perCycle(afterFew, afterMany, MANY_CYCLES),
        overFew: overAll(start, afterFew),
        overMany: overAll(afterFew, afterMany),
      }
    }

    const roots: WeakRef<ShadowRoot>[] = []
    const watchRoot = () => {
      const root = element.querySelector('[data-conciv-root]')?.shadowRoot
      if (root) roots.push(new WeakRef(root))
    }
    const stillHeld = () => roots.flatMap((root, cycle) => (root.deref() ? [cycle] : []))

    const mount = (): MountedConciv =>
      mountConciv(element, {
        id: 'cycled',
        engine: OpaqueEngine.createInstance('v1', {
          connect: (hostPage) => engine.connect({page: hostPage}),
          apiBase: engine.apiBase,
        }),
      })

    const emptyCycle = async () => {
      const bare = document.createElement('div')
      bare.ariaLabel = LAUNCHER
      element.append(bare)
      await expect.poll(() => element.contains(bare)).toBe(true)
      bare.remove()
    }

    const launcherCycle = async () => {
      const mounted = mount()
      await shown(LAUNCHER)
      watchRoot()
      mounted.unmount()
    }

    const openCycle = async () => {
      const mounted = mount()
      sendPanel('open')
      await shown(COMPOSER)
      watchRoot()
      mounted.unmount()
    }

    const draftCycle = async () => {
      const mounted = mount()
      sendPanel('open')
      await shown(COMPOSER)
      inWidget(COMPOSER)?.focus()
      await userEvent.keyboard(DIRTYING_KEYSTROKE)
      mounted.unmount()
    }

    const noWorse = (
      batch: string,
      grown: Reading,
      floored: Reading,
      allowed: Reading,
      cycles: number,
      allowedHeapKB: number,
    ) => {
      const seen = `${batch}, against a floor of ${JSON.stringify(floored)}`
      expect(grown.nodes, `nodes over the batch: ${seen}`).toBeLessThanOrEqual(floored.nodes + allowed.nodes)
      expect(grown.listeners, `listeners over the batch: ${seen}`).toBeLessThanOrEqual(
        floored.listeners + allowed.listeners,
      )
      expect(grown.heapKB, `heap KB over the batch: ${seen}`).toBeLessThanOrEqual(
        floored.heapKB + allowed.heapKB + allowedHeapKB * cycles,
      )
    }

    const over = (cycles: number) => (cycles === FEW_CYCLES ? 'two cycles' : 'ten cycles')
    const slice = (cycles: number) => (cycles === FEW_CYCLES ? 'overFew' : 'overMany')

    return {
      sendPanel,
      inWidget,
      shown,
      read,
      growth,
      mount,
      stillHeld,
      roots,
      emptyCycle,
      launcherCycle,
      openCycle,
      draftCycle,
      noWorse,
      over,
      slice,
    } as const
  }

  test('a cycle that mounts the widget and a cycle that also opens its panel leave no more behind in nodes, listeners or heap than the same page with no widget in it plus the one widget a page may still be holding, at two cycles and at ten, and leave the shadow root of none of the first widgets it ever mounted alive, however many widgets have lived in the page', async ({
    element,
    engine,
  }) => {
    const journey = journeyIn(element, engine)

    const floor = await journey.growth(journey.emptyCycle)
    const launched = await journey.growth(journey.launcherCycle)
    const opened = await journey.growth(journey.openCycle)
    await journey.openCycle()
    await journey.read()
    const held = journey.stillHeld()

    const census = `of ${journey.roots.length} mounted, the page still holds ${JSON.stringify(held)}`
    expect(
      held.filter((cycle) => cycle < WARMUP_CYCLES),
      `the first widgets a page ever mounted, whose shadow root it still holds: ${census}`,
    ).toEqual([])
    expect(held.length, `widgets whose shadow root a page still holds: ${census}`).toBeLessThanOrEqual(
      WIDGETS_A_PAGE_MAY_KEEP,
    )

    for (const cycles of [FEW_CYCLES, MANY_CYCLES]) {
      const slice = journey.slice(cycles)
      journey.noWorse(
        `a mount that never opens the panel, over ${journey.over(cycles)}`,
        launched[slice],
        floor[slice],
        ONE_PANEL_BEHIND,
        cycles,
        ALLOWED_HEAP_KB.launched,
      )
      journey.noWorse(
        `a mount that opens the panel, over ${journey.over(cycles)}`,
        opened[slice],
        floor[slice],
        TWO_PANELS_BEHIND,
        cycles,
        ALLOWED_HEAP_KB.opened,
      )
    }
  })

  test('a cycle that opens the panel and takes a draft stays inside its own budget at two cycles and at ten, the draft typed the moment before the host unmounted is back in its composer on the next mount, and a reader who has left the settings screen leaves no form listener on the window', async ({
    element,
    engine,
  }) => {
    const journey = journeyIn(element, engine)

    const floor = await journey.growth(journey.emptyCycle)
    const drafted = await journey.growth(journey.draftCycle)

    for (const cycles of [FEW_CYCLES, MANY_CYCLES]) {
      const slice = journey.slice(cycles)
      journey.noWorse(
        `a mount that opens the panel and takes a draft, over ${journey.over(cycles)}`,
        drafted[slice],
        floor[slice],
        TWO_PANELS_BEHIND,
        cycles,
        ALLOWED_HEAP_KB.drafted,
      )
    }

    const scope = page.elementLocator(element)
    const composer = scope.getByRole('textbox', {name: COMPOSER})
    const openKept = async () => {
      await userEvent.click(scope.getByRole('button', {name: 'Session options'}))
      await userEvent.click(scope.getByRole('button', {name: 'Session: New session'}))
      await userEvent.click(scope.getByRole('option', {name: new RegExp(KEPT.title)}))
      await expect.element(composer).toBeVisible()
    }

    const typing = journey.mount()
    journey.sendPanel('open')
    await expect.element(composer).toBeVisible()
    await openKept()
    await userEvent.fill(composer, DRAFT)
    await expect.element(composer).toHaveTextContent(DRAFT)
    typing.unmount()

    const onWindow = new Map<string, number>()
    let formsSeen = 0
    const addedToWindow = window.addEventListener
    const removedFromWindow = window.removeEventListener
    const tally = (type: string, by: number) => {
      if (!FORM_LISTENERS.test(type)) return
      onWindow.set(type, (onWindow.get(type) ?? 0) + by)
      if (by > 0) formsSeen += by
    }
    type Listener = EventListenerOrEventListenerObject | null
    window.addEventListener = (type: string, listener: Listener, options?: boolean | AddEventListenerOptions) => {
      tally(type, 1)
      Reflect.apply(addedToWindow, window, [type, listener, options])
    }
    window.removeEventListener = (type: string, listener: Listener, options?: boolean | EventListenerOptions) => {
      tally(type, -1)
      Reflect.apply(removedFromWindow, window, [type, listener, options])
    }
    onTestFinished(() => {
      window.addEventListener = addedToWindow
      window.removeEventListener = removedFromWindow
    })

    const reopened = journey.mount()
    journey.sendPanel('open')
    await expect.element(composer).toBeVisible()
    await openKept()
    await expect.element(composer).toHaveTextContent(DRAFT)

    await userEvent.click(scope.getByRole('button', {name: 'Connection'}))
    const settings = scope.getByRole('link', {name: 'Settings', exact: true})
    await userEvent.click(settings)
    await expect.element(scope.getByRole('tab', {name: 'General', selected: true})).toBeVisible()
    await userEvent.click(settings)
    await expect.element(composer).toBeVisible()

    expect(formsSeen, 'window registrations a form makes while the settings screen is open').toBeGreaterThan(0)
    expect(
      [...onWindow].filter(([, open]) => open !== 0),
      'form registrations left on window once the reader has left the settings screen',
    ).toEqual([])
    reopened.unmount()
  })
})
