import {cp, mkdir, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {chromium, type BrowserContext, type CDPSession, type Page} from 'playwright'
import {z} from 'zod'
import type {Overlay} from '@internal/overlay'
import {probeStatesScript, type Probe, type WitnessFrame} from './probes.js'

const OFFLINE_RULES = 'EXCLUDE 127.0.0.1, MAP *.test 127.0.0.1, MAP * ~NOTFOUND'
const ONLINE_RULES = 'MAP *.test 127.0.0.1'
const REPORT_WAIT_MS = 3000
const REPORT_POLL_MS = 50
const VIEWPORT = {width: 1280, height: 800}

export type Variant = {variantId: string; name: string; enabled: boolean; match: string[]; overlay: Overlay}

const OpHealthSchema = z.object({opId: z.string(), status: z.string()})
const HealthRecordSchema = z.object({
  variantId: z.string(),
  health: z.array(OpHealthSchema),
  timing: z.object({storageReadMs: z.number(), appliedAtMs: z.number()}),
})

export type HealthRecord = z.infer<typeof HealthRecordSchema>

export type ExtensionControl = {
  putVariant(variant: Variant): Promise<void>
  removeVariant(variantId: string): Promise<void>
  awaitReport(variantId: string, previousAppliedAtMs: number | null): Promise<HealthRecord | null>
}

export type Session = {context: BrowserContext; control: ExtensionControl | undefined; close(): Promise<void>}

export type Tab = {page: Page; cdp: CDPSession}

export type LaunchOptions = {userDataDir: string; offline: boolean; extensionDir?: string}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function prepareExtension(distDir: string, targetDir: string, hostPermissions: string[]): Promise<string> {
  let manifest: object
  try {
    manifest = JSON.parse(await readFile(join(distDir, 'manifest.json'), 'utf8'))
  } catch {
    throw new Error(
      `the extension is not built at ${distDir}: run "pnpm turbo run build --filter=@internal/extension" first`,
    )
  }
  await mkdir(targetDir, {recursive: true})
  await cp(distDir, targetDir, {recursive: true})
  await writeFile(join(targetDir, 'manifest.json'), JSON.stringify({...manifest, host_permissions: hostPermissions}))
  return targetDir
}

async function send(panel: Page, message: object): Promise<unknown> {
  return panel.evaluate(`chrome.runtime.sendMessage(${JSON.stringify(message)})`)
}

function expectOk(response: unknown): void {
  const ok = z.object({ok: z.literal(true)}).safeParse(response)
  if (!ok.success) throw new Error(`the extension refused the message: ${JSON.stringify(response)}`)
}

async function readHealth(panel: Page): Promise<HealthRecord[]> {
  const response = z.object({health: z.array(z.unknown())}).safeParse(await send(panel, {type: 'health.get'}))
  if (!response.success) return []
  return response.data.health.flatMap((entry) => {
    const record = HealthRecordSchema.safeParse(entry)
    return record.success ? [record.data] : []
  })
}

async function openControl(context: BrowserContext): Promise<ExtensionControl> {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  const panel = await context.newPage()
  await panel.goto(new URL('sidepanel.html', worker.url()).href)
  return {
    putVariant: async (variant) => expectOk(await send(panel, {type: 'variant.put', variant})),
    removeVariant: async (variantId) => expectOk(await send(panel, {type: 'variant.remove', variantId})),
    awaitReport: async (variantId, previous) => {
      for (let waited = 0; waited < REPORT_WAIT_MS; waited += REPORT_POLL_MS) {
        const found = (await readHealth(panel)).find(
          (record) => record.variantId === variantId && record.timing.appliedAtMs !== previous,
        )
        if (found !== undefined) return found
        await pause(REPORT_POLL_MS)
      }
      return null
    },
  }
}

export async function launchSession(options: LaunchOptions): Promise<Session> {
  const rules = options.offline ? OFFLINE_RULES : ONLINE_RULES
  const extensionArgs =
    options.extensionDir === undefined
      ? []
      : [`--disable-extensions-except=${options.extensionDir}`, `--load-extension=${options.extensionDir}`]
  const context = await chromium.launchPersistentContext(options.userDataDir, {
    channel: 'chromium',
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    args: [...extensionArgs, `--host-resolver-rules=${rules}`],
  })
  const control = options.extensionDir === undefined ? undefined : await openControl(context)
  return {context, control, close: () => context.close()}
}

export async function openTab(session: Session, cpuThrottle: number, witness: string | undefined): Promise<Tab> {
  const page = await session.context.newPage()
  await page.bringToFront()
  const cdp = await session.context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', {rate: cpuThrottle})
  await cdp.send('Performance.enable')
  if (witness !== undefined) await page.addInitScript({content: witness})
  return {page, cdp}
}

export async function clearCache(tab: Tab): Promise<void> {
  await tab.cdp.send('Network.enable')
  await tab.cdp.send('Network.clearBrowserCache')
}

export async function readTaskMs(tab: Tab): Promise<number> {
  const {metrics} = await tab.cdp.send('Performance.getMetrics')
  const task = metrics.find((metric) => metric.name === 'TaskDuration')
  return (task?.value ?? 0) * 1000
}

export async function settle(page: Page, ms: number): Promise<void> {
  await page.evaluate(
    (wait) =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, wait)))
      }),
    ms,
  )
}

const WitnessFramesSchema = z.array(
  z.object({t: z.number(), blank: z.boolean(), states: z.array(z.string().nullable())}),
)

export async function readWitness(page: Page): Promise<WitnessFrame[]> {
  const raw = await page.evaluate(() => {
    const handle: unknown = Reflect.get(window, '__s02Witness')
    if (typeof handle !== 'object' || handle === null) return null
    Reflect.set(handle, 'stopped', true)
    return Reflect.get(handle, 'frames')
  })
  const frames = WitnessFramesSchema.safeParse(raw)
  return frames.success ? frames.data : []
}

const ProbeStatesSchema = z.array(z.string().nullable())

export async function readProbeStates(page: Page, probes: Probe[]): Promise<(string | null)[]> {
  const states = ProbeStatesSchema.safeParse(await page.evaluate(probeStatesScript(probes)))
  return states.success ? states.data : []
}

export async function readFingerprint(page: Page): Promise<string> {
  return page.evaluate(() => `${location.href}|${document.body?.innerHTML.length ?? 0}`)
}
