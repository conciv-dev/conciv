import {readFile} from 'node:fs/promises'
import type {BrowserContext, Page} from 'playwright'
import {z} from 'zod'
import type {Anchor, resolveAnchor} from '@internal/overlay-runtime'
import {withLoadedPage} from './loader.js'
import {
  buildRecords,
  ResolutionSchema,
  SiteOpsSchema,
  type ReresolveRecord,
  type Resolution,
  type SiteOps,
} from './records.js'

type PageResolution = {
  status: string
  fingerprint: {tag: string; text: string; path: string} | null
}

function readInPage(anchors: Anchor[]): PageResolution[] {
  const runtime: {resolveAnchor: typeof resolveAnchor} = Reflect.get(window, '__concivOverlay')
  const clean = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 80)
  const position = (element: Element): number =>
    Array.from(element.parentElement?.children ?? [])
      .filter((sibling) => sibling.localName === element.localName)
      .indexOf(element) + 1
  const buildPath = (element: Element): string => {
    const parts: string[] = []
    for (let node: Element | null = element; node !== null && node !== document.body; node = node.parentElement) {
      parts.unshift(`${node.localName}:nth-of-type(${position(node)})`)
    }
    return ['body', ...parts].join(' > ')
  }
  return anchors.map((anchor) => {
    const resolved = runtime.resolveAnchor(document, anchor)
    const element = resolved.element
    if (element === null) return {status: resolved.status, fingerprint: null}
    return {
      status: resolved.status,
      fingerprint: {tag: element.localName, text: clean(element.textContent ?? ''), path: buildPath(element)},
    }
  })
}

async function resolveOps(page: Page, site: SiteOps): Promise<Resolution[]> {
  const raw = await page.evaluate(
    readInPage,
    site.ops.map((op) => op.anchor),
  )
  return z.array(ResolutionSchema).length(site.ops.length).parse(raw)
}

export async function readSiteOps(file: string): Promise<SiteOps> {
  return SiteOpsSchema.parse(JSON.parse(await readFile(file, 'utf8')))
}

export type SiteTargets = {site: SiteOps; day0Target: string; dayNTarget: string; runtimeFile: string}

export async function reresolveSite(context: BrowserContext, targets: SiteTargets): Promise<ReresolveRecord[]> {
  const day0 = await withLoadedPage(context, targets.day0Target, targets.runtimeFile, (page) =>
    resolveOps(page, targets.site),
  )
  const dayN = await withLoadedPage(context, targets.dayNTarget, targets.runtimeFile, (page) =>
    resolveOps(page, targets.site),
  )
  return buildRecords(targets.site, day0, dayN)
}
