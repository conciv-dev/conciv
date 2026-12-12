import {describe, expect, test as baseTest} from 'vitest'
import {cdp, userEvent} from 'vitest/browser'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createFakeEngine, type FakeEngine, type FakeHarness} from '@internal/test-utils'
import {z} from 'zod'
import {PanelDefinition, createConciv} from '../../src/mount.js'

describe('a widget mounted and unmounted again and again leaves nothing behind that grows', () => {
  const FEW_HELD_BY_V8_ALLOCATION_SITES = 4

  const KEPT_WIDGET_SLACK = 1.25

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

  type Measured = z.output<typeof DomCountersSchema> & {readonly alive: number}

  const read = async (rounds: readonly Round[]): Promise<Measured> => {
    await collectGarbage()
    const counters = DomCountersSchema.parse(await cdp().send('Memory.getDOMCounters'))
    return {...counters, alive: rounds.filter((round) => round.panel.deref() !== undefined).length}
  }

  const steady = (reads: readonly Measured[]): boolean => {
    const [before, last] = reads.slice(-2)
    return (
      before !== undefined &&
      last !== undefined &&
      before.nodes === last.nodes &&
      before.jsEventListeners === last.jsEventListeners &&
      before.alive === last.alive
    )
  }

  const measure = async (rounds: readonly Round[]): Promise<Measured> => {
    const reads: Measured[] = []
    await expect
      .poll(
        async () => {
          reads.push(await read(rounds))
          return steady(reads)
        },
        {interval: 500, timeout: 10_000},
      )
      .toBe(true)
    return reads.at(-1) ?? read(rounds)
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

  const engineFor = (sessionId: string): FakeEngine =>
    createFakeEngine({harnesses: [imageHarness], sessions: [{id: sessionId, title: 'Leak guard'}]})

  const withWidget = async <T>(engine: FakeEngine, use: (shadow: Shadow) => Promise<T>): Promise<T> => {
    const container = document.createElement('div')
    container.style.width = '400px'
    container.style.height = '600px'
    document.body.append(container)
    const handle = createConciv({
      settings: {surface: 'dock', launcher: false},
      engine: OpaqueEngine.createInstance('v1', {connection: engine.connection, apiBase: engine.apiBase}),
    })
    const host = new WeakRef(container)
    const shadow: Shadow = () => host.deref()?.querySelector('[data-conciv-root]')?.shadowRoot ?? null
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

  type Typed = {readonly image: File; readonly text: string}

  const attach = async (shadow: Shadow, typed: Typed): Promise<Round> => {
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
  }

  const typeAndAttach = (engine: FakeEngine, typed: Typed): Promise<Round> =>
    withWidget(engine, (shadow) => attach(shadow, typed))

  const mountedRounds = async (image: File, rounds: {readonly from: number; readonly to: number}): Promise<Round[]> => {
    const done: Round[] = []
    for (let round = rounds.from; round <= rounds.to; round += 1) {
      const engine = engineFor(`ses_leakguard${round}`)
      try {
        done.push(await typeAndAttach(engine, {image, text: roundText(round)}))
      } finally {
        await engine.dispose()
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

  baseTest('a widget mounted and unmounted again and again leaves nothing behind that grows', async () => {
    const image = await pngFile()
    const empty = await measure([])
    const early = await mountedRounds(image, {from: 1, to: 5})
    const atFive = await measure(early)
    const rounds = [...early, ...(await mountedRounds(image, {from: 6, to: 25}))]
    const atTwentyFive = await measure(rounds)

    expect(atFive.alive).toBeGreaterThan(0)
    const perWidget = {
      listeners: (atFive.jsEventListeners - empty.jsEventListeners) / atFive.alive,
      nodes: (atFive.nodes - empty.nodes) / atFive.alive,
    }
    const keptWidgets = atTwentyFive.alive - atFive.alive
    expect(keptWidgets, 'a leak keeps all 20 widgets mounted after the fifth').toBeLessThanOrEqual(
      FEW_HELD_BY_V8_ALLOCATION_SITES,
    )
    expect(atTwentyFive.jsEventListeners - atFive.jsEventListeners).toBeLessThanOrEqual(
      keptWidgets * perWidget.listeners * KEPT_WIDGET_SLACK,
    )
    expect(atTwentyFive.nodes - atFive.nodes).toBeLessThanOrEqual(keptWidgets * perWidget.nodes * KEPT_WIDGET_SLACK)
    const pasted = rounds.map((round) => round.pasted)
    expect(pasted.filter((url) => url.startsWith('blob:'))).toHaveLength(25)
    expect(await Promise.all(pasted.map(revoked))).toEqual(pasted.map(() => true))

    const kept = engineFor('ses_leakguardreadback')
    try {
      await typeAndAttach(kept, {image, text: 'the draft read back'})
      await withWidget(kept, async (shadow) => {
        await expect.poll(() => composerText(shadow)).toContain('the draft read back')
        await expect.poll(() => blobUrls(shadow).length).toBeGreaterThan(0)
      })
    } finally {
      await kept.dispose()
    }
    expect(await deleteDrafts()).toBe('deleted')
  })
})
