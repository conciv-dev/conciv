import {onTestFinished} from 'vitest'
import {screen} from '@solidjs/testing-library'
import type userEvent from '@testing-library/user-event'

export const PHONE = {width: 390, height: 844}

export const TABLET = {width: 768, height: 1024}

const PAGE_CSS = [
  '.vp-card {margin-left: 0px}',
  '@media (max-width: 600px) {.vp-card {margin-left: 7px}}',
  '.vp-wide {width: 100vw}',
  '.vp-tall {height: 4000px}',
].join('\n')

const COMPONENT_CSS = ['.vp-inner {margin-left: 0px}', '@media (max-width: 600px) {.vp-inner {margin-left: 5px}}'].join(
  '\n',
)

export async function settled() {
  for (const frames of [0, 1, 2]) await new Promise((resolve) => requestAnimationFrame(() => resolve(frames)))
}

export function buildPage() {
  const style = document.createElement('style')
  style.textContent = PAGE_CSS
  document.head.append(style)
  const made = new Map<string, HTMLElement>()
  for (const name of ['vp-card', 'vp-wide', 'vp-tall']) {
    const element = document.createElement('div')
    element.className = name
    element.textContent = name
    document.body.append(element)
    made.set(name, element)
  }
  onTestFinished(() => {
    for (const element of made.values()) element.remove()
    style.remove()
  })
  return {
    width: window.innerWidth,
    card: made.get('vp-card') ?? document.body,
    wide: made.get('vp-wide') ?? document.body,
  }
}

export function mountComponent() {
  const host = document.createElement('div')
  document.body.append(host)
  const root = host.attachShadow({mode: 'open'})
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(COMPONENT_CSS)
  root.adoptedStyleSheets = [sheet]
  const inner = document.createElement('div')
  inner.className = 'vp-inner'
  inner.textContent = 'inside the component'
  root.append(inner)
  onTestFinished(() => host.remove())
  return inner
}

export function placeInThePage(text: string, at: {start: number; top: number}) {
  const element = document.createElement('div')
  element.style.cssText = `position: absolute; inset-inline-start: ${at.start}px; inset-block-start: ${at.top}px; width: 120px; height: 44px`
  element.textContent = text
  document.body.append(element)
  onTestFinished(() => element.remove())
  return element
}

export function placeWidgetOverThePage() {
  const host = document.querySelector('[data-conciv-root]')
  if (!(host instanceof HTMLElement)) return
  host.style.position = 'fixed'
  host.style.inset = '0'
}

export async function openViewportTab(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('tab', {name: 'Viewport'}))
  return screen.findByRole('tabpanel', {name: 'Viewport'})
}

export function withoutGlobal(key: string) {
  for (let node: object | null = window; node !== null; node = Object.getPrototypeOf(node)) {
    const descriptor = Object.getOwnPropertyDescriptor(node, key)
    if (descriptor === undefined) continue
    const host = node
    Reflect.deleteProperty(host, key)
    onTestFinished(() => {
      Object.defineProperty(host, key, descriptor)
    })
    return
  }
}

export function documentState() {
  return {
    html: Array.from(document.documentElement.attributes, (attribute) => `${attribute.name}=${attribute.value}`)
      .toSorted()
      .join('|'),
    body: Array.from(document.body.attributes, (attribute) => `${attribute.name}=${attribute.value}`)
      .toSorted()
      .join('|'),
    sheets: Array.from(document.styleSheets, (sheet) => {
      try {
        return Array.from(sheet.cssRules, (rule) => rule.cssText).join(' ')
      } catch {
        return 'unreadable'
      }
    }).join('||'),
    children: `${document.documentElement.childElementCount}:${document.body.childElementCount}`,
    innerWidth: window.innerWidth,
    rect: Element.prototype.getBoundingClientRect,
    attach: Element.prototype.attachShadow,
    insert: CSSStyleSheet.prototype.insertRule,
    scrollTo: window.scrollTo,
    matchMedia: window.matchMedia,
  }
}
