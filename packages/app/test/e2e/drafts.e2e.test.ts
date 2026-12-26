import {describe, expect, onTestFinished, test as baseTest} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {z} from 'zod'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import {PANEL_EVENT, type WidgetPanelCommand} from '@conciv/types/event-bus'
import {mountConciv} from '../../src/mount.js'

describe('a draft typed just before the host unmounts the widget', () => {
  const CYCLES = 8

  const KEPT = {id: 'ses_draftskept', title: 'Kept'}

  const TYPED_IN = Array.from({length: CYCLES}, (_value, cycle) => ({
    id: `ses_draftscycle${cycle}`,
    title: `Cycle ${cycle}`,
  }))

  const LONG_DRAFT = `long ${'draft '.repeat(12000)}tail`

  const StoredDraftSchema = z.object({text: z.union([z.string(), z.record(z.string(), z.unknown())])})

  const emptyDrafts = (): Promise<void> =>
    new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('conciv-drafts')
      request.addEventListener('success', () => resolve())
      request.addEventListener('error', () => reject(request.error))
    })

  const openDrafts = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open('conciv-drafts')
      request.addEventListener('success', () => resolve(request.result))
      request.addEventListener('error', () => reject(request.error))
    })

  const storedDrafts = (own: ReadonlySet<string>): Promise<Map<string, string | undefined>> =>
    new Promise((resolve, reject) => {
      void openDrafts().then((database) => {
        const documents = database.transaction('documents').objectStore('documents')
        const keys = documents.getAllKeys()
        const values = documents.getAll()
        values.addEventListener('success', () => {
          database.close()
          resolve(
            new Map(
              keys.result.flatMap((key, index): [string, string | undefined][] => {
                if (!own.has(String(key))) return []
                const parsed = StoredDraftSchema.safeParse(JSON.parse(String(values.result[index])))
                if (!parsed.success) return []
                const text = parsed.data.text
                return [[String(key), typeof text === 'string' ? text : undefined]]
              }),
            ),
          )
        })
        values.addEventListener('error', () => {
          database.close()
          reject(values.error)
        })
      }, reject)
    })

  const tappedConsole = (): string[] => {
    const lines: string[] = []
    const printed = console.error
    console.error = (...args: unknown[]) => {
      lines.push(args.map((arg) => (typeof arg === 'object' ? JSON.stringify(arg) : String(arg))).join(' '))
      printed(...args)
    }
    onTestFinished(() => {
      console.error = printed
    })
    return lines
  }

  const test = baseTest.extend<{element: HTMLElement; engine: FakeEngine}>({
    element: async ({task: _task}, use) => {
      const element = document.createElement('div')
      document.body.append(element)
      await use(element)
      element.remove()
    },
    engine: async ({task: _task}, use) => {
      const engine = createFakeEngine({sessions: [KEPT, ...TYPED_IN]})
      await use(engine)
      engine.dispose()
    },
  })

  const widget = (element: HTMLElement, engine: FakeEngine) => {
    const mount = () =>
      mountConciv(element, {
        id: 'drafts_outlive_close',
        engine: OpaqueEngine.createInstance('v1', {
          connect: (source) => engine.connect({page: source}),
          apiBase: engine.apiBase,
        }),
      })
    const scope = page.elementLocator(element)
    const composer = scope.getByRole('textbox', {name: 'Message the conciv agent'})
    const panel = page.getByRole('dialog', {name: 'conciv chat agent'})
    const opened = async () => {
      const mounted = mount()
      element.dispatchEvent(new CustomEvent(PANEL_EVENT, {detail: 'open' satisfies WidgetPanelCommand}))
      await expect.element(composer).toBeVisible()
      return mounted
    }
    const openSession = async (title: string) => {
      await userEvent.click(scope.getByRole('button', {name: 'Session options'}))
      await userEvent.click(scope.getByRole('button', {name: /^Session: /}))
      await userEvent.click(scope.getByRole('option', {name: new RegExp(title)}))
      await expect.element(composer).toBeVisible()
    }
    const left = async (mounted: {unmount: () => void}) => {
      mounted.unmount()
      await expect.element(panel).not.toBeInTheDocument()
    }
    return {composer, openSession, opened, left}
  }

  test('is kept whole under the key of the session it was typed in, named before the draft was read, in every one of eight mount and unmount cycles, leaving every earlier session untouched and reporting no write to a closing database', async ({
    element,
    engine,
  }) => {
    await emptyDrafts()
    onTestFinished(emptyDrafts)
    const printed = tappedConsole()
    const {composer, openSession, opened, left} = widget(element, engine)
    const own = new Set(TYPED_IN.map((session) => session.id))
    const kept = new Map<string, string>()

    for (const [cycle, session] of TYPED_IN.entries()) {
      const typed = `c${cycle} alpha bravo charlie delta echo foxtrot`
      const mounted = await opened()
      await expect.element(composer).toHaveTextContent('')
      await openSession(session.title)
      await expect.element(composer).toHaveTextContent('')
      await userEvent.type(composer, typed)
      await left(mounted)
      kept.set(session.id, typed)
      await expect.poll(() => storedDrafts(own)).toEqual(new Map(kept))
    }

    expect(kept.size, 'the sessions typed into').toBe(CYCLES)
    expect(printed.filter((line) => line.includes('connection is closing'))).toEqual([])
  })

  test('comes back in the composer of the session it was typed in, whole, in a widget mounted as soon as the one it was typed in has gone, when it is long enough to be stored in pieces', async ({
    element,
    engine,
  }) => {
    await emptyDrafts()
    onTestFinished(emptyDrafts)
    const printed = tappedConsole()
    const {composer, openSession, opened, left} = widget(element, engine)

    const typing = await opened()
    await openSession(KEPT.title)
    await userEvent.fill(composer, LONG_DRAFT)
    await left(typing)

    const reading = await opened()
    await openSession(KEPT.title)
    await expect.element(composer).toHaveTextContent(LONG_DRAFT, {normalizeWhitespace: false})
    await left(reading)

    await expect.poll(() => storedDrafts(new Set([KEPT.id]))).toEqual(new Map([[KEPT.id, undefined]]))
    expect(printed.filter((line) => line.includes('connection is closing'))).toEqual([])
  })
})
