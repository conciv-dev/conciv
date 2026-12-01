import {cp, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium, type BrowserContext, type Page} from 'playwright'
import {expect, test as base} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {ApplyTiming, HealthRecord, Variant} from '../../src/types.js'
import {startSiteServer} from './site-server.js'

const DIST = fileURLToPath(new URL('../../dist', import.meta.url))
const FIXTURE_HOSTS = 'http://*.test/*'

export type Frame = {at: number; color: string; visibility: string; opacity: string; text: string}

export type ExtensionHarness = {
  context: BrowserContext
  siteUrl(host: string, path?: string): string
  putVariant(variant: Variant): Promise<void>
  readHealth(): Promise<HealthRecord[]>
  readTiming(variantId: string, after: number): Promise<ApplyTiming>
  readFrames(page: Page): Promise<Frame[]>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFrame(value: unknown): value is Frame {
  return (
    isRecord(value) &&
    typeof value.at === 'number' &&
    typeof value.color === 'string' &&
    typeof value.visibility === 'string' &&
    typeof value.opacity === 'string' &&
    typeof value.text === 'string'
  )
}

function isHealthRecord(value: unknown): value is HealthRecord {
  return isRecord(value) && typeof value.variantId === 'string' && Array.isArray(value.health) && isRecord(value.timing)
}

function readResponse(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('the extension did not answer')
  return value
}

async function installWithGrantedHosts(): Promise<string> {
  const directory = tempDir('extension-')
  await cp(DIST, directory, {recursive: true})
  const manifestFile = join(directory, 'manifest.json')
  const manifest: object = JSON.parse(await readFile(manifestFile, 'utf8'))
  await writeFile(manifestFile, JSON.stringify({...manifest, host_permissions: [FIXTURE_HOSTS]}))
  return directory
}

async function startExtension(): Promise<{harness: ExtensionHarness; close(): Promise<void>}> {
  const extension = await installWithGrantedHosts()
  const sites = await startSiteServer()
  const context = await chromium.launchPersistentContext(tempDir('profile-'), {
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--host-resolver-rules=MAP *.test 127.0.0.1',
    ],
  })
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  const panel = await context.newPage()
  await panel.goto(new URL('sidepanel.html', worker.url()).href)
  const send = async (message: unknown) =>
    readResponse(await panel.evaluate((body) => chrome.runtime.sendMessage(body), message))
  const harness: ExtensionHarness = {
    context,
    siteUrl: (host, path = '/') => `http://${host}:${sites.port}${path}`,
    putVariant: async (variant) => {
      const response = await send({type: 'variant.put', variant})
      if (response.ok !== true) throw new Error(`the extension refused the variant: ${String(response.error)}`)
    },
    readHealth: async () => {
      const response = await send({type: 'health.get'})
      return Array.isArray(response.health) ? response.health.filter(isHealthRecord) : []
    },
    readTiming: async (variantId, after) => {
      const read = async () =>
        (await harness.readHealth()).find(
          (record) => record.variantId === variantId && record.timing.appliedAtMs !== after,
        )
      await expect.poll(read).toBeDefined()
      const record = await read()
      if (record === undefined) throw new Error(`no report for ${variantId}`)
      return record.timing
    },
    readFrames: async (page) => {
      await page.waitForFunction(() => Reflect.get(window, '__done') === true)
      const frames: unknown = await page.evaluate(() => Reflect.get(window, '__frames'))
      return Array.isArray(frames) ? frames.filter(isFrame) : []
    },
  }
  return {
    harness,
    close: async () => {
      await context.close()
      await sites.close()
    },
  }
}

export const test = base.extend<{extension: ExtensionHarness}>({
  extension: async ({task: _task}, use) => {
    const started = await startExtension()
    await use(started.harness)
    await started.close()
  },
})
