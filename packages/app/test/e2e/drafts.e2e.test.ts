import {describe, expect, onTestFinished, test as baseTest} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {z} from 'zod'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import {PANEL_EVENT, type WidgetPanelCommand} from '@conciv/types/event-bus'
import {mountConciv} from '../../src/mount.js'

describe('a draft typed just before the host unmounts the widget', () => {
  const CYCLES = 8

  const KEPT = {id: 'ses_kept', title: 'Kept'}

  const LONG_DRAFT = `long ${'draft '.repeat(4000)}tail`

  const StoredDraftSchema = z.object({
    text: z.union([z.string(), z.object({blob: z.object({ids: z.array(z.string())})})]),
  })

  type StoredText = z.infer<typeof StoredDraftSchema>['text']

  const emptyDrafts = (): Promise<void> =>
    new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('conciv-drafts')
      request.addEventListener('success', () => resolve())
      request.addEventListener('blocked', () => resolve())
      request.addEventListener('error', () => reject(request.error))
    })

  const openDrafts = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open('conciv-drafts', 1)
      request.addEventListener('upgradeneeded', () => {
        request.result.createObjectStore('documents')
        request.result.createObjectStore('blobs')
      })
      request.addEventListener('success', () => resolve(request.result))
      request.addEventListener('error', () => reject(request.error))
    })

  const read = <T>(database: IDBDatabase, store: string, made: (from: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
      const request = made(database.transaction(store).objectStore(store))
      request.addEventListener('success', () => resolve(request.result))
      request.addEventListener('error', () => reject(request.error))
    })

  const connected = async <T>(run: (database: IDBDatabase) => Promise<T>): Promise<T> => {
    const database = await openDrafts()
    try {
      return await run(database)
    } finally {
      database.close()
    }
  }

  const storedDrafts = (): Promise<Map<string, StoredText>> =>
    connected(async (database) => {
      const keys = await read(database, 'documents', (from) => from.getAllKeys())
      const values = await read(database, 'documents', (from) => from.getAll())
      const entries = keys.flatMap((key, index): [string, StoredText][] => {
        const parsed = StoredDraftSchema.safeParse(JSON.parse(String(values[index])))
        return parsed.success ? [[String(key), parsed.data.text]] : []
      })
      return new Map(entries)
    })

  const joined = (text: StoredText | undefined): Promise<string | undefined> => {
    if (text === undefined || typeof text === 'string') return Promise.resolve(undefined)
    return connected(async (database) => {
      const blobs = await Promise.all(
        text.blob.ids.map((id) => read<Blob | undefined>(database, 'blobs', (from) => from.get(id))),
      )
      return (await Promise.all(blobs.map((blob) => blob?.text() ?? ''))).join('')
    })
  }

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
      const engine = createFakeEngine({sessions: [KEPT]})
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
    const openKept = async () => {
      await userEvent.click(scope.getByRole('button', {name: 'Session options'}))
      await userEvent.click(scope.getByRole('button', {name: 'Session: New session'}))
      await userEvent.click(scope.getByRole('option', {name: new RegExp(KEPT.title)}))
      await expect.element(composer).toBeVisible()
    }
    const left = async (mounted: {unmount: () => void}) => {
      mounted.unmount()
      await expect.element(panel).not.toBeInTheDocument()
    }
    return {composer, openKept, opened, left}
  }

  test('is kept whole under the key of the session it was typed in, in every one of eight mount and unmount cycles, leaving every earlier session untouched and reporting no write to a closing database', async ({
    element,
    engine,
  }) => {
    await emptyDrafts()
    onTestFinished(emptyDrafts)
    const printed = tappedConsole()
    const {composer, opened, left} = widget(element, engine)
    const taken = new Map<string, StoredText>()
    const arrived = async () => {
      const stored = await storedDrafts()
      return {
        fresh: [...stored].flatMap(([key, text]) => (taken.has(key) ? [] : [text])),
        changed: [...taken].flatMap(([key, text]) => (stored.get(key) === text ? [] : [key])),
      }
    }

    for (let cycle = 0; cycle < CYCLES; cycle += 1) {
      const typed = `c${cycle} alpha bravo charlie delta echo foxtrot`
      const mounted = await opened()
      await expect.element(composer).toHaveTextContent('')
      await userEvent.type(composer, typed)
      await left(mounted)
      await expect.poll(arrived).toEqual({fresh: [typed], changed: []})
      const stored = await storedDrafts()
      const key = [...stored.keys()].find((candidate) => !taken.has(candidate)) ?? ''
      expect(key, 'the key the draft of this cycle was written under').toMatch(/^ses_/)
      taken.set(key, typed)
    }

    expect([...taken.values()]).toHaveLength(CYCLES)
    expect(await arrived()).toEqual({fresh: [], changed: []})
    expect(printed.filter((line) => line.includes('connection is closing'))).toEqual([])
  })

  test('comes back in the composer of the session it was typed in, whole, when it was long enough to be stored in pieces', async ({
    element,
    engine,
  }) => {
    await emptyDrafts()
    onTestFinished(emptyDrafts)
    const printed = tappedConsole()
    const {composer, openKept, opened, left} = widget(element, engine)

    const typing = await opened()
    await openKept()
    await userEvent.fill(composer, LONG_DRAFT)
    await left(typing)

    await expect.poll(() => storedDrafts().then((stored) => joined(stored.get(KEPT.id)))).toBe(LONG_DRAFT)

    const reading = await opened()
    await openKept()
    await expect.element(composer).toHaveTextContent(LONG_DRAFT, {normalizeWhitespace: false})
    await left(reading)

    const stored = await storedDrafts()
    const inPieces = [...stored].flatMap(([key, text]) => (typeof text === 'string' ? [] : [key]))
    expect(inPieces, 'the sessions whose draft is stored in pieces').toEqual([KEPT.id])
    expect(await joined(stored.get(KEPT.id))).toBe(LONG_DRAFT)
    expect(printed.filter((line) => line.includes('connection is closing'))).toEqual([])
  })
})
