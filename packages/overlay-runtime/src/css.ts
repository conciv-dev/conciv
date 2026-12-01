const ESCAPE = /\\(?:([0-9a-fA-F]{1,6})\s?|([^\n]))/g
const URL_CALL = /url\(\s*(['"]?)([^)]*)/gi
const BLOCKED_FUNCTION = /(?:^|[^a-z0-9-])(?:-webkit-)?(?:image-set|image|src|expression)\s*\(/i
const IMPORT = /@import/i

function stripComments(css: string): string {
  let out = ''
  let position = 0
  for (;;) {
    const open = css.indexOf('/*', position)
    const close = open === -1 ? -1 : css.indexOf('*/', open + 2)
    if (close === -1) return out + css.slice(position)
    out += css.slice(position, open)
    position = close + 2
  }
}

function decode(css: string): string {
  return stripComments(css).replace(ESCAPE, (_match, hex: string | undefined, literal: string | undefined) => {
    if (hex === undefined) return literal ?? ''
    const codePoint = Number.parseInt(hex, 16)
    return codePoint === 0 || codePoint > 0x10ffff ? '�' : String.fromCodePoint(codePoint)
  })
}

export function isSafeCss(css: string): boolean {
  const flat = decode(css)
  if (IMPORT.test(flat) || BLOCKED_FUNCTION.test(flat)) return false
  return Array.from(flat.matchAll(URL_CALL), (match) => (match[2] ?? '').trim()).every((url) => /^data:/i.test(url))
}

function hasConstructedSheets(doc: Document): boolean {
  return doc.defaultView !== null && 'adoptedStyleSheets' in doc && typeof doc.defaultView.CSSStyleSheet === 'function'
}

function installConstructedSheet(doc: Document, css: string): () => void {
  const view = doc.defaultView
  if (view === null) return () => undefined
  const sheet = new view.CSSStyleSheet()
  sheet.replaceSync(css)
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet]
  return () => {
    doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((entry) => entry !== sheet)
  }
}

function appendStyleElement(doc: Document, css: string): () => void {
  const style = doc.createElement('style')
  style.textContent = css
  const parent = doc.head ?? doc.documentElement
  parent.append(style)
  return () => style.remove()
}

export function installStylesheet(doc: Document, css: string): () => void {
  return hasConstructedSheets(doc) ? installConstructedSheet(doc, css) : appendStyleElement(doc, css)
}
