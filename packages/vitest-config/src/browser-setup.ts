import '@testing-library/jest-dom/vitest'
import {afterEach, beforeAll, beforeEach, inject} from 'vitest'
import {commands, page, server} from 'vitest/browser'
import {cleanup, configure} from '@solidjs/testing-library'
import {vitestErrors} from '@conciv/errors'

configure({asyncUtilTimeout: inject('concivPollTimeoutMs')})

declare module 'vitest/browser' {
  interface BrowserCommands {
    concivTraceStart: () => Promise<void>
    concivTraceStop: (path?: string) => Promise<void>
  }
}

const traceFailures = inject('concivTraceFailures')

const lazyRoutes = import.meta.glob('/src/**/*.lazy.{ts,tsx}')
const shellLazyRoutes = import.meta.glob('@conciv-test-shell/src/**/*.lazy.{ts,tsx}')
const packageWarmers = import.meta.glob<{default: () => Promise<unknown>}>('/test/utils/warm-lazy-chunks.{ts,tsx}')

beforeAll(async () => {
  await Promise.all([
    ...Object.values(lazyRoutes).map((load) => load()),
    ...Object.values(shellLazyRoutes).map((load) => load()),
    ...Object.values(packageWarmers).map(async (load) => (await load()).default()),
  ])
})

function deleted(name: string): Promise<void> {
  const request = indexedDB.deleteDatabase(name)
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve())
    request.addEventListener('error', () => reject(request.error ?? vitestErrors.DATABASE_NOT_DELETED({name})))
  })
}

function expireCookies(): void {
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0]?.trim()
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  }
}

async function clearBrowserProfile(): Promise<void> {
  sessionStorage.clear()
  localStorage.clear()
  expireCookies()
  const databases = await indexedDB.databases()
  await Promise.all(databases.flatMap(({name}) => (name === undefined ? [] : [deleted(name)])))
  const stores = await caches.keys()
  await Promise.all(stores.map((store) => caches.delete(store)))
}

function removeAddedNodes(parent: Element, kept: ReadonlySet<Element>): void {
  for (const child of Array.from(parent.children)) if (!kept.has(child)) child.remove()
}

beforeEach(({onTestFinished}) => {
  const address = location.href
  const head = new Set(document.head.children)
  const body = new Set(document.body.children)
  onTestFinished(async () => {
    removeAddedNodes(document.head, head)
    removeAddedNodes(document.body, body)
    history.replaceState(null, '', address)
    await clearBrowserProfile()
  })
})

afterEach(cleanup)

const SHOT_NAME_MAX = 200

beforeEach(async () => {
  if (traceFailures) await commands.concivTraceStart()
})

afterEach(async ({task}) => {
  const failed = task.result?.state === 'fail'
  if (!failed && !traceFailures) return
  const name = task.fullTestName.replace(/\W/g, '-')
  const capped = name.length > SHOT_NAME_MAX ? `${name.slice(0, SHOT_NAME_MAX)}-${task.id}` : name
  const file = task.file.filepath.split('/').at(-1) ?? 'test'
  const saved = `${server.config.attachmentsDir}/failure-screenshots/${file}/${capped}`
  if (failed) await page.screenshot({path: `${saved}.png`})
  if (traceFailures) await commands.concivTraceStop(failed ? `${saved}.trace.zip` : undefined)
})

const viewport = inject('concivViewport')
afterEach(() => page.viewport(viewport.width, viewport.height))
