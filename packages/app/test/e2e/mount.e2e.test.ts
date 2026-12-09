import {describe, expect, test as baseTest} from 'vitest'
import {cdp, page, userEvent} from 'vitest/browser'
import {widgetErrors} from '@conciv/errors'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createFakeEngine, FakeLLM, type FakeEngine, type FakeHarness} from '@internal/test-utils'
import {z} from 'zod'
import {EngineDefinition, PanelDefinition, createConciv, mountConciv, type ConcivHandle} from '../../src/mount.js'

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

    const other = createConciv({plugins: [[{id: 'servers-mode-host'}, {}]]})
    handles.push(other)
    await other.mount(otherElement)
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
    await trusted.rpc(PanelDefinition).open()
    await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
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

describe('a widget mounted and unmounted ten times leaves nothing behind', () => {
  const DomCountersSchema = z.object({nodes: z.number(), jsEventListeners: z.number()})

  const imageHarness: FakeHarness = {
    models: [{id: 'fake-model', name: 'Fake model'}],
    defaultModel: 'fake-model',
    modelsFailed: false,
    harness: {id: 'fake', name: 'Fake harness', imageInput: 'native', persistentPty: false},
    login: {loggedIn: true},
  }

  const collectGarbage = async (): Promise<void> => {
    for (let pass = 0; pass < 3; pass += 1) await cdp().send('HeapProfiler.collectGarbage')
  }

  const measure = async (): Promise<z.output<typeof DomCountersSchema>> => {
    await collectGarbage()
    return DomCountersSchema.parse(await cdp().send('Memory.getDOMCounters'))
  }

  const pngFile = async (): Promise<File> => {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 2
    const context = canvas.getContext('2d')
    if (context !== null) {
      context.fillStyle = '#ff0000'
      context.fillRect(0, 0, 2, 2)
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (blob === null) throw new Error('the canvas made no png')
    return new File([blob], 'shot.png', {type: 'image/png'})
  }

  const composerSelector = '[role="textbox"][aria-label="Message the conciv agent"]'

  const blobImageSelector = 'img[src^="blob:"]'

  type Round = {readonly panel: WeakRef<Element>; readonly pasted: string}

  type Shadow = () => ShadowRoot | null

  const roundEngine = (round: number): FakeEngine =>
    createFakeEngine({harnesses: [imageHarness], sessions: [{id: `ses_leakguard${round}`, title: `Round ${round}`}]})

  const withWidget = async <T>(engine: FakeEngine, use: (shadow: Shadow) => Promise<T>): Promise<T> => {
    const container = document.createElement('div')
    container.style.width = '400px'
    container.style.height = '600px'
    document.body.append(container)
    const handle = createConciv({
      settings: {surface: 'dock', launcher: false},
      engine: OpaqueEngine.createInstance('v1', {connection: engine.connection, apiBase: engine.apiBase}),
    })
    const shadow: Shadow = () => container.querySelector('[data-conciv-root]')?.shadowRoot ?? null
    try {
      await handle.mount(container)
      await handle.rpc(PanelDefinition).open()
      await expect
        .poll(
          () =>
            Boolean(shadow()?.querySelector('button[aria-label="Model: Fake model"]')) &&
            Boolean(shadow()?.querySelector(composerSelector)),
        )
        .toBe(true)
      return await use(shadow)
    } finally {
      handle.unmount()
      container.remove()
    }
  }

  const composerText = (shadow: Shadow): string => shadow()?.querySelector(composerSelector)?.textContent ?? ''

  const blobUrls = (shadow: Shadow): string[] =>
    [...(shadow()?.querySelectorAll(blobImageSelector) ?? [])].flatMap((shown) =>
      shown instanceof HTMLImageElement ? [shown.src] : [],
    )

  const roundText = (round: number): string => `draft of round ${round}`

  const typeAndAttach = (engine: FakeEngine, typed: {readonly image: File; readonly text: string}): Promise<Round> =>
    withWidget(engine, async (shadow) => {
      const composer = shadow()?.querySelector(composerSelector)
      if (!(composer instanceof HTMLElement)) throw new Error('the widget shows no composer')
      const before = new Set(blobUrls(shadow))
      composer.focus()
      const clipboard = new DataTransfer()
      clipboard.items.add(typed.image)
      composer.dispatchEvent(
        new ClipboardEvent('paste', {bubbles: true, cancelable: true, composed: true, clipboardData: clipboard}),
      )
      await expect.poll(() => blobUrls(shadow).filter((url) => !before.has(url)).length).toBeGreaterThan(0)
      const pasted = blobUrls(shadow).find((url) => !before.has(url)) ?? ''
      await userEvent.keyboard(typed.text)
      await expect.poll(() => composerText(shadow)).toContain(typed.text)
      const panel = shadow()?.querySelector('[data-conciv-panel]')
      if (!(panel instanceof Element)) throw new Error('the widget shows no panel')
      return {panel: new WeakRef(panel), pasted}
    })

  const mountedRounds = async (image: File, rounds: {readonly from: number; readonly to: number}): Promise<Round[]> => {
    const done: Round[] = []
    for (let round = rounds.from; round <= rounds.to; round += 1) {
      const engine = roundEngine(round)
      try {
        done.push(await typeAndAttach(engine, {image, text: roundText(round)}))
      } finally {
        engine.dispose()
      }
    }
    return done
  }

  const revoked = (url: string): Promise<boolean> =>
    fetch(url).then(
      () => false,
      () => true,
    )

  const deleteDrafts = (): Promise<'deleted' | 'blocked'> =>
    new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('conciv-drafts')
      request.addEventListener('blocked', () => resolve('blocked'))
      request.addEventListener('success', () => resolve('deleted'))
      request.addEventListener('error', () => reject(request.error))
    })

  baseTest('a widget mounted and unmounted ten times leaves nothing behind', async () => {
    const image = await pngFile()
    const first = await mountedRounds(image, {from: 1, to: 2})
    const settled = await measure()
    const middle = await mountedRounds(image, {from: 3, to: 9})
    const lastEngine = roundEngine(10)
    try {
      const last = await typeAndAttach(lastEngine, {image, text: roundText(10)})
      const after = await measure()
      const rounds = [...first, ...middle, last]

      expect(after.jsEventListeners).toBe(settled.jsEventListeners)
      expect(Math.abs(after.nodes - settled.nodes)).toBeLessThanOrEqual(50)
      await expect
        .poll(async () => {
          await collectGarbage()
          return rounds.filter((round) => round.panel.deref() !== undefined).length
        })
        .toBe(0)
      const pasted = rounds.map((round) => round.pasted)
      expect(pasted.filter((url) => url.startsWith('blob:'))).toHaveLength(10)
      expect(await Promise.all(pasted.map(revoked))).toEqual(pasted.map(() => true))

      const readBack = await withWidget(lastEngine, async (shadow) => {
        await expect.poll(() => composerText(shadow)).toContain(roundText(10))
        await expect.poll(() => blobUrls(shadow).length).toBeGreaterThan(0)
        return composerText(shadow)
      })
      expect(readBack).toContain(roundText(10))
    } finally {
      lastEngine.dispose()
    }
    expect(await deleteDrafts()).toBe('deleted')
  })
})
