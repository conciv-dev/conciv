import {isEditableHost, isElement} from './fields.js'
import {capText, collapse, type Scrubber} from './redact.js'
import type {Anchor} from './schema.js'

const ANCHOR_TEXT_MAX = 80
const IMPLICIT_ROLES: Record<string, string> = {
  a: 'link',
  button: 'button',
  nav: 'navigation',
  main: 'main',
  header: 'banner',
  footer: 'contentinfo',
  img: 'img',
  select: 'combobox',
  textarea: 'textbox',
  form: 'form',
  ul: 'list',
  ol: 'list',
  li: 'listitem',
  table: 'table',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
}
const INPUT_ROLES: Record<string, string> = {
  checkbox: 'checkbox',
  radio: 'radio',
  button: 'button',
  submit: 'button',
  reset: 'button',
  search: 'searchbox',
  range: 'slider',
  number: 'spinbutton',
}
const TEXT_SKIPPED = ['script', 'style', 'noscript', 'template', 'svg', 'textarea', 'select', 'input']

function escapeIdentifier(value: string): string {
  const escaped = value.replace(/[^\w-]/g, (char) => `\\${char}`)
  return /^\d/.test(escaped) ? `\\3${escaped.charAt(0)} ${escaped.slice(1)}` : escaped
}

function escapeAttributeValue(value: string): string {
  return value.replace(/["\\]/g, (char) => `\\${char}`)
}

function segment(element: Element): string {
  const parent = element.parentElement
  if (parent === null) return element.localName
  const sameTag = Array.from(parent.children).filter((sibling) => sibling.localName === element.localName)
  return sameTag.length > 1 ? `${element.localName}:nth-of-type(${sameTag.indexOf(element) + 1})` : element.localName
}

function cssPath(doc: Document, element: Element): string {
  const parts: string[] = []
  let node: Element | null = element
  while (node !== null && node !== doc.documentElement) {
    const id = node.id
    if (id !== '' && doc.querySelectorAll(`#${escapeIdentifier(id)}`).length === 1) {
      parts.unshift(`#${escapeIdentifier(id)}`)
      break
    }
    parts.unshift(segment(node))
    node = node.parentElement
  }
  return parts.length === 0 ? element.localName : parts.join(' > ')
}

function readRole(element: Element): string | undefined {
  const explicit = element.getAttribute('role')
  if (explicit !== null && explicit !== '') return explicit
  if (element.localName === 'input')
    return INPUT_ROLES[(element.getAttribute('type') ?? 'text').toLowerCase()] ?? 'textbox'
  return IMPLICIT_ROLES[element.localName]
}

function collectVisibleText(element: Element, parts: string[]): void {
  if (TEXT_SKIPPED.includes(element.localName) || isEditableHost(element)) return
  for (const child of Array.from(element.childNodes)) {
    if (parts.join(' ').length > ANCHOR_TEXT_MAX * 2) return
    if (child.nodeType === 3) parts.push(child.nodeValue ?? '')
    else if (isElement(child)) collectVisibleText(child, parts)
  }
}

function alternatives(element: Element, scrub: Scrubber): string[] {
  const tag = element.localName
  const name = element.getAttribute('name')
  const label = element.getAttribute('aria-label')
  const classes = Array.from(element.classList).slice(0, 2)
  const candidates = [
    name === null || name === '' ? '' : `${tag}[name="${escapeAttributeValue(scrub.text(name))}"]`,
    label === null || label === '' ? '' : `${tag}[aria-label="${escapeAttributeValue(scrub.text(label))}"]`,
    classes.length === 0 ? '' : `${tag}.${classes.map(escapeIdentifier).join('.')}`,
  ]
  return candidates.filter((candidate) => candidate !== '').slice(0, 3)
}

export function buildAnchor(doc: Document, element: Element, scrub: Scrubber): Anchor {
  const css = cssPath(doc, element)
  const parts: string[] = []
  collectVisibleText(element, parts)
  const text = capText(scrub.text(collapse(parts.join(' '))), ANCHOR_TEXT_MAX)
  const role = readRole(element)
  const alt = alternatives(element, scrub)
  const matches = Array.from(doc.querySelectorAll(css))
  const position = matches.indexOf(element)
  return {
    css,
    ...(alt.length === 0 ? {} : {alt}),
    ...(role === undefined ? {} : {role}),
    ...(text === '' ? {} : {text}),
    ...(matches.length > 1 && position >= 0 ? {nth: position} : {}),
  }
}
