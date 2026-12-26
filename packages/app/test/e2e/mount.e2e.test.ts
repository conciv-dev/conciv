import {describe, expect, onTestFinished, test as baseTest, vi} from 'vitest'
import {cdp, page, userEvent} from 'vitest/browser'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createFakeEngine, FakeLLM, type FakeEngine} from '@internal/test-utils'
import {Layer} from 'effect'
import {makeEngineRpcClient} from '@conciv/client'
import {Command, createScopedRuntime, Log, Plugin} from '@conciv/frontend-plugin-api'
import {compose} from '@conciv/frontend-plugin-api/host'
import type {ConcivSurface} from '@conciv/types/config-types'
import {PANEL_EVENT, type WidgetPanelCommand} from '@conciv/types/event-bus'
import {listenerMap} from '@zag-js/focus-visible'
import {mountConciv, type MountedConciv, type PluginEntry} from '../../src/mount.js'

describe('a page lets go of the first widget it ever mounted', () => {
  const COLLECTIONS = 3
  const SETTLE_MS = 150
  const QUIET_MS = 1000
  const LAUNCHER = 'Open conciv chat'

  const test = baseTest.extend<{element: HTMLElement; engine: FakeEngine}>({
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
  })

  test('the shadow root of the first widget a page mounts, the one widget whose focus tracking every later widget on the page shares, is gone once that widget unmounts, and every navigation its reader starts and cancels, however many of them and however many widgets the page has mounted, leaves the focus tracking of the page claimed', async ({
    element,
    engine,
  }) => {
    const session = cdp()
    const inHost = (host: HTMLElement, label: string) =>
      Boolean(host.querySelector('[data-conciv-root]')?.shadowRoot?.querySelector(`[aria-label="${label}"]`))
    const inWidget = (label: string) => inHost(element, label)
    const watchRoot = (): WeakRef<ShadowRoot> | undefined => {
      const root = element.querySelector('[data-conciv-root]')?.shadowRoot
      return root ? new WeakRef(root) : undefined
    }
    const mount = (id: string, host: HTMLElement = element) =>
      mountConciv(host, {
        id,
        engine: OpaqueEngine.createInstance('v1', {
          connect: (hostPage) => engine.connect({page: hostPage}),
          apiBase: engine.apiBase,
        }),
      })
    const collectOnce = async () => {
      await session.send('HeapProfiler.collectGarbage')
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
    }
    const collect = async () => {
      await session.send('Runtime.discardConsoleEntries')
      for (let collection = 0; collection < COLLECTIONS; collection += 1) await collectOnce()
    }
    const stillThereAfter = async (step: string, root: WeakRef<ShadowRoot>) => {
      await collectOnce()
      return `${step}: ${root.deref() ? 'still alive' : 'freed'}`
    }
    const whatKeptIt = async (root: WeakRef<ShadowRoot>) => {
      const elements = root.deref()?.querySelectorAll('*').length ?? 0
      const hostCarriesIt = Boolean(element.querySelector('[data-conciv-root]'))
      const counters = await session.send('Memory.getDOMCounters')
      const heap = await session.send('Runtime.getHeapUsage')
      const steps = [await stillThereAfter('after a fourth collection', root)]
      if (root.deref()) {
        await new Promise((resolve) => setTimeout(resolve, QUIET_MS))
        steps.push(await stillThereAfter(`after ${QUIET_MS} ms of quiet and a fifth collection`, root))
      }
      if (root.deref()) {
        await session.send('Runtime.discardConsoleEntries')
        steps.push(
          await stillThereAfter('after the console entries logged since were discarded and a sixth collection', root),
        )
      }
      return `; it holds ${elements} element(s), the host element ${hostCarriesIt ? 'still carries' : 'no longer carries'} a widget root, the page reads ${counters.documents} document(s), ${counters.nodes} node(s), ${counters.jsEventListeners} listener(s) and ${Math.round(heap.usedSize / 1024)} KB of heap, and ${steps.join('; ')}`
    }

    const first = mount('first')
    await expect.poll(() => inWidget(LAUNCHER)).toBe(true)
    const firstRoot = watchRoot()
    first.unmount()
    expect(firstRoot, 'a weak reference to the shadow root of the first widget the page mounted').toBeDefined()
    await collect()
    const survivor = firstRoot?.deref() ? firstRoot : undefined
    const why = survivor ? await whatKeptIt(survivor) : ''
    expect(
      Boolean(survivor),
      `the shadow root of the first widget this page mounted, still alive after it unmounted and the page collected three times${why}`,
    ).toBe(false)

    const stillMounted = mount('still-mounted')
    await expect.poll(() => inWidget(LAUNCHER)).toBe(true)
    const alongside = document.createElement('div')
    document.body.append(alongside)
    onTestFinished(() => alongside.remove())
    const second = mount('alongside', alongside)
    await expect.poll(() => inHost(alongside, LAUNCHER)).toBe(true)

    for (const navigation of [1, 2, 3]) {
      window.dispatchEvent(new Event('beforeunload', {cancelable: true}))
      await expect
        .poll(() => listenerMap.size, {
          message: `windows whose focus tracking zag has set up, once a reader of a page holding two widgets has started navigation ${navigation} and stayed: zero of them means the next root to ask, a panel of ours among them, is captured for the life of the page`,
        })
        .toBe(1)
    }
    second.unmount()
    stillMounted.unmount()
  })
})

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

  test('an engine a host builds itself, copying the public shape, is refused, reported and mounts nothing, and leaves nothing listening on the element, and a settings object that cannot say where the widget sits is reported the same way and leaves nothing listening on the window', async ({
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

    const unsayableSurface = mountConciv(element, {
      settings: {
        get surface(): ConcivSurface {
          throw new Error('this host page cannot say where its widget sits')
        },
      },
    })

    await expect.poll(() => reported.length).toBe(2)
    expect(reported[1]).toEqual(expect.objectContaining({code: 'widget.MOUNT_FAILED'}))
    unsayableSurface.unmount()
    window.dispatchEvent(new Event('beforeunload', {cancelable: true}))
    await expect
      .poll(() => listenerMap.size, {
        message:
          'windows whose focus tracking zag has set up, once a mount that failed before it could report itself has been unmounted and a reader has started a navigation and stayed: one of them is a claim of ours that no unmount can take back',
      })
      .toBe(0)
  })
})

describe('the host page mounts and unmounts the widget again and again', () => {
  const WARMUP_CYCLES = 13
  const MEASURED_CYCLES = 7
  const COLLECTIONS = 3
  const SETTLE_MS = 150
  const A_CYCLE_MAY_LEAVE = {nodes: 1.5, listeners: 0.5, heapKB: 150}
  const ONE_LAUNCHER_BEHIND = {nodes: 40, listeners: 25, heapKB: 1000}
  const ONE_PANEL_BEHIND = {nodes: 500, listeners: 180, heapKB: 4000}
  const WIDGETS_A_PAGE_MAY_KEEP = 5
  const DRAFT = 'Half-written question'
  const DIRTYING_KEYSTROKE = 'H'
  const RENAMED = 'Named the moment before'
  const ANNOUNCEMENTS = 'conciv announcements'
  const LONG_TIMER_MS = 400
  const COLLECTION_TIMER = /scheduleGc/
  const KEPT = {id: 'ses_kept', title: 'Kept'}
  const LAUNCHER = 'Open conciv chat'
  const COMPOSER = 'Message the conciv agent'
  const FORM_LISTENERS = /^form-devtools:/

  type Reading = {nodes: number; listeners: number; heapKB: number}
  type Growth = {grown: Reading; kept: number; keptNodes: number}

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
      await session.send('Runtime.discardConsoleEntries')
      for (let collection = 0; collection < COLLECTIONS; collection += 1) {
        await session.send('HeapProfiler.collectGarbage')
        await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
      }
      const counters = await session.send('Memory.getDOMCounters')
      const heap = await session.send('Runtime.getHeapUsage')
      return {nodes: counters.nodes, listeners: counters.jsEventListeners, heapKB: Math.round(heap.usedSize / 1024)}
    }

    const overAll = (before: Reading, after: Reading): Reading => ({
      nodes: after.nodes - before.nodes,
      listeners: after.listeners - before.listeners,
      heapKB: after.heapKB - before.heapKB,
    })

    const roots: WeakRef<ShadowRoot>[] = []
    const watchRoot = () => {
      const root = element.querySelector('[data-conciv-root]')?.shadowRoot
      if (root) roots.push(new WeakRef(root))
    }
    const stillHeld = () => roots.flatMap((root, cycle) => (root.deref() ? [cycle] : []))

    const nodesUnder = (node: Node): number => {
      const shadow = node instanceof Element ? node.shadowRoot : null
      let nodes = shadow ? 1 + nodesUnder(shadow) : 1
      for (const child of node.childNodes) nodes += nodesUnder(child)
      return nodes
    }
    const nodesStillUnder = (cycle: number): number => {
      const root = roots[cycle]?.deref()
      return root ? nodesUnder(root.host) : 0
    }

    const growth = async (cycle: () => Promise<void>): Promise<Growth> => {
      for (let warm = 0; warm < WARMUP_CYCLES; warm += 1) await cycle()
      const start = await read()
      const heldAtStart = new Set(stillHeld())
      for (let measured = 0; measured < MEASURED_CYCLES; measured += 1) await cycle()
      const end = await read()
      const kept = stillHeld().filter((held) => !heldAtStart.has(held))
      return {
        grown: overAll(start, end),
        kept: kept.length,
        keptNodes: kept.reduce((nodes, held) => nodes + nodesStillUnder(held), 0),
      }
    }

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
      watchRoot()
      mounted.unmount()
    }

    const whatTheKeptWidgetsStillHold = (measured: Growth, oneWidget: Reading): Reading => {
      const share = Math.min(1, measured.keptNodes / oneWidget.nodes)
      return {
        nodes: measured.keptNodes,
        listeners: oneWidget.listeners * share,
        heapKB: oneWidget.heapKB * share,
      }
    }

    const noWorse = (batch: string, measured: Growth, floor: Growth, oneWidget: Reading) => {
      const {grown, kept} = measured
      const floored = floor.grown
      const residue = whatTheKeptWidgetsStillHold(measured, oneWidget)
      const allowed = {
        nodes: floored.nodes + residue.nodes + A_CYCLE_MAY_LEAVE.nodes * MEASURED_CYCLES,
        listeners: floored.listeners + residue.listeners + A_CYCLE_MAY_LEAVE.listeners * MEASURED_CYCLES,
        heapKB: floored.heapKB + residue.heapKB + A_CYCLE_MAY_LEAVE.heapKB * MEASURED_CYCLES,
      }
      const seen = `${batch}: ${JSON.stringify(grown)} over ${MEASURED_CYCLES} cycles, against a floor of ${JSON.stringify(floored)} and ${JSON.stringify(residue)} for the ${kept} widget(s), ${measured.keptNodes} node(s) between them, the page took hold of during the batch`
      expect(grown.nodes, `nodes: ${seen}`).toBeLessThanOrEqual(allowed.nodes)
      expect(grown.listeners, `listeners: ${seen}`).toBeLessThanOrEqual(allowed.listeners)
      expect(grown.heapKB, `heap KB: ${seen}`).toBeLessThanOrEqual(allowed.heapKB)
    }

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
    } as const
  }

  test('once a page has mounted enough widgets to stop warming up, a cycle that mounts the widget and a cycle that also opens its panel each leave it no more nodes, listeners or heap per cycle than the same page with no widget in it, give or take a widget the page took hold of while they were measured, and the page holds the shadow roots of no more widgets than it may, however many have lived in it', async ({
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
    expect(held.length, `widgets whose shadow root a page still holds: ${census}`).toBeLessThanOrEqual(
      WIDGETS_A_PAGE_MAY_KEEP,
    )

    journey.noWorse('a mount that never opens the panel', launched, floor, ONE_LAUNCHER_BEHIND)
    journey.noWorse('a mount that opens the panel', opened, floor, ONE_PANEL_BEHIND)
  })

  test('once a page has mounted enough widgets to stop warming up, a cycle that opens the panel and takes a draft leaves it no more per cycle than the same page with no widget in it and leaves the page holding the shadow roots of no more of those widgets than it may, the draft typed the moment before the host unmounted is back in its composer on the next mount, a reader who has left the settings screen leaves no form listener on the window, and a session renamed the moment before the host let the widget go leaves no collection timer running', async ({
    element,
    engine,
  }) => {
    const journey = journeyIn(element, engine)

    const floor = await journey.growth(journey.emptyCycle)
    const drafted = await journey.growth(journey.draftCycle)

    journey.noWorse('a mount that opens the panel and takes a draft', drafted, floor, ONE_PANEL_BEHIND)

    const held = journey.stillHeld()
    expect(
      held.length,
      `widgets whose shadow root a page still holds after it has taken a draft in each of them: of ${journey.roots.length} mounted, the page still holds ${JSON.stringify(held)}`,
    ).toBeLessThanOrEqual(WIDGETS_A_PAGE_MAY_KEEP)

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

    const reopened = journey.mount()
    journey.sendPanel('open')
    await expect.element(composer).toBeVisible()
    await openKept()
    await expect.element(composer).toHaveTextContent(DRAFT)

    type Listener = EventListenerOrEventListenerObject | null
    const onWindow = new Map<string, number>()
    const handlerNumbers = new WeakMap<EventListenerOrEventListenerObject, number>()
    let handlersSeen = 0
    let formsSeen = 0
    const addedToWindow = window.addEventListener
    const removedFromWindow = window.removeEventListener
    const registration = (type: string, listener: Listener, options?: boolean | AddEventListenerOptions) => {
      const capturing = typeof options === 'boolean' ? options : (options?.capture ?? false)
      if (listener !== null && !handlerNumbers.has(listener)) {
        handlersSeen += 1
        handlerNumbers.set(listener, handlersSeen)
      }
      const handler = listener === null ? 'nothing' : `handler ${handlerNumbers.get(listener)}`
      return `${type}, ${capturing ? 'capturing' : 'bubbling'}, ${handler}`
    }
    const tally = (type: string, key: string, by: number) => {
      if (!FORM_LISTENERS.test(type)) return
      if (by < 0 && !onWindow.has(key)) return
      onWindow.set(key, (onWindow.get(key) ?? 0) + by)
      if (by > 0) formsSeen += by
    }
    window.addEventListener = (type: string, listener: Listener, options?: boolean | AddEventListenerOptions) => {
      tally(type, registration(type, listener, options), 1)
      Reflect.apply(addedToWindow, window, [type, listener, options])
    }
    window.removeEventListener = (type: string, listener: Listener, options?: boolean | EventListenerOptions) => {
      tally(type, registration(type, listener, options), -1)
      Reflect.apply(removedFromWindow, window, [type, listener, options])
    }
    onTestFinished(() => {
      window.addEventListener = addedToWindow
      window.removeEventListener = removedFromWindow
    })

    await userEvent.click(scope.getByRole('button', {name: 'Connection'}))
    const settings = scope.getByRole('link', {name: 'Settings', exact: true})
    await userEvent.click(settings)
    await expect.element(scope.getByRole('tab', {name: 'General', selected: true})).toBeVisible()
    await userEvent.click(settings)
    await expect.element(composer).toBeVisible()

    expect(formsSeen, 'window registrations a form makes while the settings screen is open').toBeGreaterThan(0)
    expect(
      [...onWindow].filter(([, open]) => open !== 0),
      'form registrations, each its own event type, capture flag and handler, left on window once the reader has left the settings screen',
    ).toEqual([])

    type ArmedTimer = {delay: number; stack: string; handler: WeakRef<object>}
    const armed: ArmedTimer[] = []
    const armedBy = (entry: ArmedTimer) =>
      `${entry.delay} ms, ${
        entry.stack
          .split('\n')
          .find((frame) => COLLECTION_TIMER.test(frame))
          ?.trim() ?? entry.stack
      }`
    const setTimeoutOnPage = window.setTimeout
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) => {
      if (typeof handler === 'function' && (delay ?? 0) >= LONG_TIMER_MS)
        armed.push({delay: delay ?? 0, stack: new Error('armed').stack ?? '', handler: new WeakRef(handler)})
      return Reflect.apply(setTimeoutOnPage, window, [handler, delay, ...rest]) as number
    }) as typeof window.setTimeout
    onTestFinished(() => {
      window.setTimeout = setTimeoutOnPage
    })

    await userEvent.click(scope.getByRole('button', {name: 'Connection'}))
    const card = scope.getByRole('dialog', {name: 'Connection'})
    await userEvent.click(card.getByRole('button', {name: 'Rename session'}))
    await userEvent.fill(scope.getByRole('textbox', {name: 'Session title'}), RENAMED)
    await userEvent.keyboard('{Enter}')
    await expect.poll(() => journey.inWidget(ANNOUNCEMENTS)?.textContent).toBe(`Renamed to ${RENAMED}`)

    reopened.unmount()
    await journey.read()

    expect(
      armed.filter((entry) => entry.handler.deref()).map(armedBy),
      'collection timers still pending once the host has let go of a widget whose reader renamed the session',
    ).toEqual([])
  })
})
