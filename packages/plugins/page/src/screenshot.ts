import {CONCIV_UI_SELECTOR} from './conciv-ui.js'
import type {SnapdomPlugin} from '@zumer/snapdom'
import type {Page} from './page-root.js'
import {isElement, isHtml} from './elements.js'

const WEBP_QUALITY = 0.8

const UNPAINTED: readonly string[] = ['transparent', 'rgba(0, 0, 0, 0)']

export function paintedBackground(element: Element | null): string | undefined {
  if (element === null) return undefined
  const color = getComputedStyle(element).backgroundColor
  return UNPAINTED.includes(color) ? paintedBackground(element.parentElement) : color
}

export const CONCIV_HIDDEN_WARNING =
  'conciv\'s own panel was left out of this capture; turn on Settings > Advanced > "Let the agent inspect conciv" to include it'

export function concivHiddenWarnings(page: Pick<Page, 'document'>, inspectable: boolean): string[] {
  if (inspectable) return []
  return page.document.querySelector(CONCIV_UI_SELECTOR) === null ? [] : [CONCIV_HIDDEN_WARNING]
}

export type PageScreenshot = {width: number; height: number; warnings?: string[]; data: Uint8Array<ArrayBuffer>}

function readable(page: Page, selector: string): boolean {
  try {
    page.document.querySelector(selector)
    return true
  } catch {
    return false
  }
}

export async function screenshot(
  input: {exclude?: string[]; dpr?: number},
  {snapdom}: typeof import('@zumer/snapdom'),
  page: Page,
  inspectable: boolean,
): Promise<PageScreenshot> {
  const requested = input.exclude ?? []
  const warnings = [
    ...requested
      .filter((selector) => !readable(page, selector))
      .map((selector) => `ignored invalid selector: ${selector}`),
    ...concivHiddenWarnings(page, inspectable),
  ]
  const shown = page.scope === page.document ? page.document.documentElement : page.body
  const capture = await snapdom(shown, {
    clip: 'viewport',
    dpr: input.dpr ?? 1,
    exclude: [
      ...(inspectable ? [] : [CONCIV_UI_SELECTOR]),
      ...requested.filter((selector) => readable(page, selector)),
    ],
    excludeMode: 'remove',
    embedFonts: true,
    plugins: capturePlugins,
    backgroundColor: paintedBackground(shown) ?? paintedBackground(page.document.body),
  })
  const blob = await capture.toBlob({format: 'webp', quality: WEBP_QUALITY})
  const bitmap = await createImageBitmap(blob)
  const {width, height} = bitmap
  bitmap.close()
  return {width, height, ...(warnings.length > 0 ? {warnings} : {}), data: new Uint8Array(await blob.arrayBuffer())}
}

const keepBodyMargins: SnapdomPlugin = {
  name: 'keep-body-margins',
  afterClone: (context) => {
    const root = context.clone
    const body = root?.querySelector(':scope > body')
    if (!isElement(root) || !isHtml(root) || !isElement(body) || !isHtml(body)) return
    body.style.removeProperty('margin-top')
    body.style.removeProperty('margin-bottom')
    root.style.display = 'flow-root'
  },
}

const keepOneLineText: SnapdomPlugin = {
  name: 'keep-one-line-text',
  afterClone: (context) => {
    const root = context.clone
    const sources = context.nodeMap
    if (!root || !(sources instanceof Map)) return
    const pinnedToOneLine = (box: Element): boolean => {
      const source = sources.get(box)
      return (
        isHtml(box) &&
        box.style.getPropertyValue('text-wrap-mode') === 'nowrap' &&
        isElement(source) &&
        getComputedStyle(source).getPropertyValue('text-wrap-mode') !== 'nowrap'
      )
    }
    const carryOneLine = (box: Element, pinned: boolean): void => {
      for (const child of box.children) {
        if (pinned && isHtml(child)) child.style.setProperty('text-wrap-mode', 'nowrap')
        carryOneLine(child, pinned || pinnedToOneLine(child))
      }
    }
    carryOneLine(root, pinnedToOneLine(root))
  },
}

const keepWhatTheEyeSees: SnapdomPlugin = {
  name: 'keep-what-the-eye-sees',
  afterClone: (context) => {
    const sources = context.nodeMap
    if (!(sources instanceof Map)) return
    for (const [box, source] of sources) {
      if (!isHtml(box) || !isElement(source)) continue
      const shown = getComputedStyle(source)
      box.style.setProperty('transition', 'none', 'important')
      box.style.setProperty('animation', 'none', 'important')
      box.style.setProperty('opacity', shown.opacity, 'important')
      box.style.setProperty('visibility', shown.visibility, 'important')
    }
  },
}

export const capturePlugins: SnapdomPlugin[] = [keepBodyMargins, keepOneLineText, keepWhatTheEyeSees]
