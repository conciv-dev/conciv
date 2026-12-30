import {composedClosest, composedContains} from './support.js'
import {isDocument, isElement, isShadowRoot} from '../realm.js'
import {accessibleName, apart, labelElements, namedByContent, roleOf} from './accessible-name.js'

const marks = ['data-agent-confirm', 'data-agent-confirm-on', 'data-agent-hidden', 'data-agent-secret']

function covers(region: Element, actions: readonly string[] | undefined) {
  const only = region.getAttribute('data-agent-confirm-on')
  if (only == null || actions === undefined) {
    return true
  }
  const named = only.split(/\s+/).filter(Boolean)
  return !named.length || named.some((action) => actions.includes(action))
}

function confirmingRegion(start: Node, actions: readonly string[] | undefined): Element | null {
  const region = composedClosest<Element>(start, '[data-agent-confirm]')
  if (!region) {
    return null
  }
  if (covers(region, actions)) {
    return region
  }
  const above = region.parentNode
  return above ? confirmingRegion(above, actions) : null
}

function confirmOf(elements: Element[], actions?: readonly string[]) {
  const texts = new Set<string>()
  for (const el of elements) {
    const text = confirmingRegion(el, actions)?.getAttribute('data-agent-confirm')
    if (text != null) {
      texts.add(text.trim().slice(0, 200) || 'This needs a person.')
    }
  }
  return texts.size ? [...texts].join('; ') : undefined
}

const isOffLimits = (elements: Element[]) => elements.some((el) => composedClosest(el, '[data-agent-hidden]'))

const isSecret = (elements: Element[]) => elements.some((el) => composedClosest(el, '[data-agent-secret]'))

const unread = 'input, select, textarea, [hidden]'

function textOf(el: Element, skip: Element[] = []) {
  let text = ''
  const walk = (node: Node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        text += child.textContent
      } else if (
        isElement(child) &&
        !skip.includes(child) &&
        !child.matches(unread) &&
        !child.hasAttribute('data-agent-hidden') &&
        child.getAttribute('aria-hidden') !== 'true'
      ) {
        const before = text
        text = ''
        walk(child)
        const own = text.trim() && apart(child, text) ? ` ${text} ` : text
        text = before + own
      }
    }
  }
  walk(el)
  return text.replace(/\s+/g, ' ').trim()
}

const namersOf = (el: Element) => {
  const root = el.getRootNode()
  const byId = (id: string) => (isDocument(root) || isShadowRoot(root) ? root.getElementById(id) : null)
  return (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).flatMap((id) => (id && byId(id)) || [])
}

function nameOf(el: Element) {
  const by = namersOf(el)
  const labels = labelElements(el)
  const legend =
    el.localName === 'fieldset' ? [...el.children].filter((child) => child.localName === 'legend').slice(0, 1) : []
  const content = namedByContent.includes(roleOf(el)) ? [el] : []
  const sources = [...by, ...labels, ...legend, ...content]
  const within = sources.flatMap((source) => [...source.querySelectorAll('[aria-labelledby]')].flatMap(namersOf))
  const read = [...sources, ...within]
  const marked = (source: Element) => {
    const region = composedClosest(source, '[data-agent-secret]')
    return source !== el && !!region && (region === source || !composedContains(region, el))
  }
  if (
    !isOffLimits(read) &&
    !isSecret(legend) &&
    !read.some((source) => marked(source) || source.querySelector('[data-agent-hidden], [data-agent-secret]'))
  ) {
    return accessibleName(el)
  }
  const shown = (elements: Element[]) =>
    elements
      .filter((each) => !isOffLimits([each]) && !marked(each))
      .map((each) => textOf(each, [...each.querySelectorAll('[data-agent-secret]')]))
      .join(' ')
      .trim()
  return (
    shown(by) ||
    el.getAttribute('aria-label')?.trim() ||
    shown(labels) ||
    (isSecret(legend) ? '' : shown(legend)) ||
    shown(content)
  )
}

function distance(a: string, b: string) {
  let row = Array.from({length: b.length + 1}, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    row = next
  }
  return row[b.length] ?? 0
}

function reportIdleMarks(el: Element) {
  if (el.hasAttribute('data-agent-confirm-on') && !el.hasAttribute('data-agent-confirm')) {
    reportError(new Error('data-agent-confirm-on does nothing without data-agent-confirm on the same element.'))
  }
  for (const {name} of el.attributes) {
    const near =
      name.startsWith('data-agent-') && !marks.includes(name) && marks.find((mark) => distance(name, mark) <= 2)
    if (near) {
      reportError(new Error(`${name} isn't an agent mark, so it does nothing. Did you mean ${near}?`))
    }
  }
}

function checkMarks({elements, marked}: {elements: Element[]; marked: WeakSet<Element>}) {
  if (!import.meta.env?.DEV) {
    return
  }
  for (const start of elements) {
    for (let el: Element | null = start; el && !marked.has(el); el = el.parentElement) {
      marked.add(el)
      reportIdleMarks(el)
    }
  }
}

export {checkMarks, confirmOf, isOffLimits, isSecret, nameOf, textOf, unread}
