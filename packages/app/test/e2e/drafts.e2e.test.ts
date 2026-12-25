import {describe, expect, onTestFinished, test as baseTest} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {z} from 'zod'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createFakeEngine, type FakeEngine} from '@internal/test-utils'
import {PANEL_EVENT, type WidgetPanelCommand} from '@conciv/types/event-bus'
import {mountConciv} from '../../src/mount.js'

describe('a draft typed just before the host unmounts the widget', () => {
  const CYCLES = 8

  const LONG_DRAFT = `long ${'draft '.repeat(4000)}tail`

  const StoredDraftSchema = z.object({
    text: z.union([z.string(), z.object({blob: z.object({ids: z.array(z.string())})})]),
  })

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

  const storedTexts = (): Promise<z.infer<typeof StoredDraftSchema>['text'][]> =>
    connected(async (database) => {
      const stored = await read(database, 'documents', (from) => from.getAll())
      return stored.flatMap((entry: unknown) => {
        const parsed = StoredDraftSchema.safeParse(JSON.parse(String(entry)))
        return parsed.success ? [parsed.data.text] : []
      })
    })

  const storedText = async (starting: string): Promise<string> => {
    const texts = await storedTexts()
    const whole = texts.flatMap((text) => (typeof text === 'string' ? [text] : []))
    return whole.find((text) => text.startsWith(starting)) ?? ''
  }

  const storedTextInPieces = async (): Promise<string> => {
    const texts = await storedTexts()
    const pieces = texts.flatMap((text) => (typeof text === 'string' ? [] : [text]))[0]
    if (!pieces) return ''
    return connected(async (database) => {
      const blobs = await Promise.all(
        pieces.blob.ids.map((id) => read<Blob | undefined>(database, 'blobs', (from) => from.get(id))),
      )
      const chunks = await Promise.all(blobs.map((blob) => blob?.text() ?? ''))
      return chunks.join('')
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
      const engine = createFakeEngine()
      await use(engine)
      engine.dispose()
    },
  })

  test('is kept whole in the local store, in every one of eight mount and unmount cycles and for a draft long enough to be stored in pieces, and no cycle reports a write to a closing database', async ({
    element,
    engine,
  }) => {
    await emptyDrafts()
    onTestFinished(emptyDrafts)
    const printed = tappedConsole()
    const mount = () =>
      mountConciv(element, {
        id: 'drafts_outlive_close',
        engine: OpaqueEngine.createInstance('v1', {
          connect: (source) => engine.connect({page: source}),
          apiBase: engine.apiBase,
        }),
      })
    const composer = page.getByRole('textbox', {name: 'Message the conciv agent'})
    const panel = page.getByRole('dialog', {name: 'conciv chat agent'})
    const open = () =>
      element.dispatchEvent(new CustomEvent(PANEL_EVENT, {detail: 'open' satisfies WidgetPanelCommand}))

    for (let cycle = 0; cycle < CYCLES; cycle += 1) {
      const typed = `c${cycle} alpha bravo charlie delta echo foxtrot`
      const mounted = mount()
      open()
      await expect.element(composer).toBeVisible()
      await userEvent.type(composer.element(), typed)
      mounted.unmount()
      await expect.element(panel).not.toBeInTheDocument()
      await expect.poll(() => storedText(`c${cycle} `)).toBe(typed)
    }

    const mounted = mount()
    open()
    await expect.element(composer).toBeVisible()
    await userEvent.fill(composer.element(), LONG_DRAFT)
    mounted.unmount()
    await expect.element(panel).not.toBeInTheDocument()
    await expect.poll(storedTextInPieces).toBe(LONG_DRAFT)

    expect(printed.filter((line) => line.includes('connection is closing'))).toEqual([])
  })
})
