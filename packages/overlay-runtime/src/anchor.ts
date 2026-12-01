import type {Anchor, AnchorStrategy, ResolvedAnchor} from './types.js'

const SKIPPED_TAGS = ['script', 'style', 'template', 'noscript', 'head']

const IMPLICIT_ROLES: Record<string, string> = {
  button: 'button',
  nav: 'navigation',
  main: 'main',
  aside: 'complementary',
  header: 'banner',
  footer: 'contentinfo',
  form: 'form',
  ul: 'list',
  ol: 'list',
  li: 'listitem',
  img: 'img',
  table: 'table',
  dialog: 'dialog',
  article: 'article',
  select: 'combobox',
  textarea: 'textbox',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
}

const MISSING: ResolvedAnchor = {element: null, status: 'missing'}

type ResolveOptions = {fallbacks: boolean}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function queryAll(doc: Document, selector: string): Element[] {
  try {
    return Array.from(doc.querySelectorAll(selector))
  } catch {
    return []
  }
}

function queryFirst(doc: Document, selector: string): Element | null {
  try {
    return doc.querySelector(selector)
  } catch {
    return null
  }
}

function pick(doc: Document, selector: string, nth: number | undefined): Element | null {
  if (nth === undefined) return queryFirst(doc, selector)
  return queryAll(doc, selector)[nth] ?? null
}

function readRole(element: Element): string | undefined {
  const explicit = element.getAttribute('role')?.trim().split(/\s+/)[0]
  if (explicit) return explicit
  const name = element.localName
  if (name === 'a') return element.hasAttribute('href') ? 'link' : undefined
  return Object.hasOwn(IMPLICIT_ROLES, name) ? IMPLICIT_ROLES[name] : undefined
}

function searchable(doc: Document): Element[] {
  const root = doc.body ?? doc.documentElement
  return Array.from(root.querySelectorAll('*')).filter((element) => !SKIPPED_TAGS.includes(element.localName))
}

function startsWithText(element: Element, fingerprint: string): boolean {
  return normalize(element.textContent ?? '').startsWith(fingerprint)
}

function deepest(candidates: Element[]): Element | null {
  const leaf = candidates.find(
    (candidate) => !candidates.some((other) => other !== candidate && candidate.contains(other)),
  )
  return leaf ?? null
}

function findByText(doc: Document, text: string, role: string | undefined): Element | null {
  const fingerprint = normalize(text)
  if (fingerprint === '') return null
  const matches = searchable(doc).filter(
    (element) => (role === undefined || readRole(element) === role) && startsWithText(element, fingerprint),
  )
  return deepest(matches)
}

function found(element: Element | null, strategy: AnchorStrategy): ResolvedAnchor | undefined {
  if (element === null) return undefined
  return {element, status: strategy === 'css' ? 'applied' : 'moved', strategy}
}

function resolveAlt(doc: Document, alt: readonly string[]): ResolvedAnchor | undefined {
  for (const selector of alt) {
    const hit = found(queryFirst(doc, selector), 'alt')
    if (hit) return hit
  }
  return undefined
}

function resolveFingerprint(doc: Document, anchor: Anchor): ResolvedAnchor | undefined {
  if (anchor.role !== undefined && anchor.text !== undefined) {
    const hit = found(findByText(doc, anchor.text, anchor.role), 'role-text')
    if (hit) return hit
  }
  if (anchor.text !== undefined) return found(findByText(doc, anchor.text, undefined), 'text')
  return undefined
}

export function resolveWith(doc: Document, anchor: Anchor, options: ResolveOptions): ResolvedAnchor {
  const primary = found(pick(doc, anchor.css, anchor.nth), 'css')
  if (primary) return primary
  const alternate = resolveAlt(doc, anchor.alt ?? [])
  if (alternate) return alternate
  if (!options.fallbacks) return MISSING
  return resolveFingerprint(doc, anchor) ?? MISSING
}

export function resolveAnchor(doc: Document, anchor: Anchor): ResolvedAnchor {
  return resolveWith(doc, anchor, {fallbacks: true})
}
