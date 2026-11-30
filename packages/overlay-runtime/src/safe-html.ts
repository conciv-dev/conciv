const ALLOWED_TAGS = [
  'div',
  'span',
  'p',
  'a',
  'ul',
  'ol',
  'li',
  'strong',
  'em',
  'img',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'section',
  'button',
]
const ALLOWED_ATTRIBUTES = [
  'class',
  'id',
  'title',
  'role',
  'lang',
  'dir',
  'alt',
  'width',
  'height',
  'href',
  'rel',
  'src',
  'type',
]
const XHTML = 'http://www.w3.org/1999/xhtml'

export type ParsedHtml = {ok: true; nodes: Node[]} | {ok: false}

function isAllowedAttribute(name: string): boolean {
  return ALLOWED_ATTRIBUTES.includes(name) || name.startsWith('aria-')
}

function isSafeLink(doc: Document, element: Element): boolean {
  const href = element.getAttribute('href')
  const rel = element.getAttribute('rel') ?? ''
  if (!rel.toLowerCase().split(/\s+/).includes('noopener')) return false
  if (href === null) return true
  try {
    const url = new URL(href, doc.baseURI)
    return url.protocol === 'https:' || url.origin === (doc.location?.origin ?? '')
  } catch {
    return false
  }
}

function isSafeSource(element: Element): boolean {
  return /^data:/i.test((element.getAttribute('src') ?? '').trim())
}

function isAllowedElement(doc: Document, element: Element): boolean {
  if (element.namespaceURI !== XHTML || !ALLOWED_TAGS.includes(element.localName)) return false
  if (!element.getAttributeNames().every(isAllowedAttribute)) return false
  if (element.localName === 'a') return isSafeLink(doc, element)
  if (element.localName === 'img') return element.hasAttribute('src') && isSafeSource(element)
  if (element.localName === 'button') return element.getAttribute('type') === 'button'
  return !element.hasAttribute('src') && !element.hasAttribute('href')
}

export function parseSafeHtml(doc: Document, html: string): ParsedHtml {
  const view = doc.defaultView
  if (view === null) return {ok: false}
  const parsed = new view.DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html')
  const elements = Array.from(parsed.body.querySelectorAll('*'))
  if (parsed.head.childElementCount > 0 || !elements.every((element) => isAllowedElement(doc, element))) {
    return {ok: false}
  }
  return {ok: true, nodes: Array.from(parsed.body.childNodes, (node) => doc.importNode(node, true))}
}
