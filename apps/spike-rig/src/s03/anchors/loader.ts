import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {chromium, type Browser, type BrowserContext, type Page} from 'playwright'

const RUNTIME_GLOBAL = '__concivOverlay'
export const DEFAULT_RUNTIME_FILE = fileURLToPath(
  new URL('../../../../../packages/overlay-runtime/dist/overlay-runtime.global.js', import.meta.url),
)

const LOCAL_HOST = '127.0.0.1'
const PASSIVE_PROTOCOLS = ['data:', 'blob:', 'about:', 'cid:']
const UNDECIDED_PREFIX = 'UNDECIDED: '

function undecided(reason: string): Error {
  return new Error(`${UNDECIDED_PREFIX}${reason}`)
}

export function undecidedReason(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.message.startsWith(UNDECIDED_PREFIX)) return undefined
  return error.message.slice(UNDECIDED_PREFIX.length)
}

function isLocalUrl(url: URL): boolean {
  if (url.protocol === 'file:') return true
  return url.protocol === 'http:' && url.hostname === LOCAL_HOST
}

export function localUrl(target: string): string {
  const url = URL.canParse(target) ? new URL(target) : new URL(pathToFileURL(resolve(target)))
  if (!isLocalUrl(url)) throw new Error(`non-local target refused (D19): ${target}`)
  return url.href
}

function isLocalRequest(raw: string): boolean {
  if (!URL.canParse(raw)) return false
  const url = new URL(raw)
  return isLocalUrl(url) || PASSIVE_PROTOCOLS.includes(url.protocol)
}

function firstLine(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.split('\n')[0] ?? message
}

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch()
  } catch (error) {
    throw undecided(`browser-unavailable: ${firstLine(error)}`)
  }
}

export async function withContext<T>(run: (context: BrowserContext) => Promise<T>): Promise<T> {
  const browser = await launch()
  try {
    const context = await browser.newContext()
    await context.route('**/*', (route) =>
      isLocalRequest(route.request().url()) ? route.continue() : route.abort('blockedbyclient'),
    )
    return await run(context)
  } finally {
    await browser.close()
  }
}

export async function snapshotPage(
  context: BrowserContext,
  target: string,
  outFile: string,
): Promise<{file: string; bytes: number}> {
  const page = await context.newPage()
  try {
    await page.goto(localUrl(target))
    const session = await context.newCDPSession(page)
    const {data} = await session.send('Page.captureSnapshot', {format: 'mhtml'})
    await mkdir(dirname(outFile), {recursive: true})
    await writeFile(outFile, data)
    return {file: outFile, bytes: Buffer.byteLength(data)}
  } finally {
    await page.close()
  }
}

async function readRuntime(runtimeFile: string): Promise<string> {
  try {
    return await readFile(runtimeFile, 'utf8')
  } catch {
    throw undecided('runtime-absent')
  }
}

async function hasRuntimeGlobal(page: Page): Promise<boolean> {
  return page.evaluate((name) => {
    const runtime: unknown = Reflect.get(window, name)
    return typeof runtime === 'object' && runtime !== null && 'resolveAnchor' in runtime
  }, RUNTIME_GLOBAL)
}

async function injectRuntime(page: Page, runtimeFile: string = DEFAULT_RUNTIME_FILE): Promise<void> {
  const source = await readRuntime(runtimeFile)
  await page.evaluate(source)
  if (!(await hasRuntimeGlobal(page))) throw undecided('runtime-absent')
}

export async function withLoadedPage<T>(
  context: BrowserContext,
  target: string,
  runtimeFile: string,
  run: (page: Page) => Promise<T>,
): Promise<T> {
  const page = await context.newPage()
  try {
    await page.goto(localUrl(target))
    await injectRuntime(page, runtimeFile)
    return await run(page)
  } finally {
    await page.close()
  }
}
