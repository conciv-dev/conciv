import {html as parse5Html, parseFragment, type DefaultTreeAdapterTypes} from 'parse5'
import type {CompileError} from './compile-types.js'
import {indexPath, keyPath, preview, ROOT_PATH} from './paths.js'
import {isSafeCss, type Overlay} from './schema.js'

type HtmlNode = DefaultTreeAdapterTypes.ChildNode
type HtmlElement = DefaultTreeAdapterTypes.Element
type HtmlAttribute = HtmlElement['attrs'][number]

const MAX_VIOLATIONS = 10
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
const GLOBAL_ATTRIBUTES = ['class', 'title', 'lang', 'dir', 'role', 'hidden', 'style']
const TAG_ATTRIBUTES: Record<string, string[]> = {
  a: ['href', 'rel', 'target'],
  img: ['src', 'alt', 'width', 'height'],
  button: ['type', 'disabled'],
}
const PREFIXED_ATTRIBUTE = /^(?:aria|data)-[a-z0-9._:-]+$/
const SCHEME_LIKE = /^[^/?#]*:/
const HTTPS_SCHEME = /^https:/i
const DATA_SCHEME = /^data:/i
const DOUBLE_SLASH = /^[\\/]{2}/
const URL_WHITESPACE = /[\t\n\r]/g
const ASCII_UPPER = /[A-Z]/g
const RELATIVE_TARGETS = ['_blank', '_self']

function asciiLower(value: string): string {
  return value.replace(ASCII_UPPER, (letter) => letter.toLowerCase())
}

function stripUrl(value: string): string {
  const text = value.replace(URL_WHITESPACE, '')
  let start = 0
  let end = text.length
  while (start < end && text.charCodeAt(start) <= 0x20) start += 1
  while (end > start && text.charCodeAt(end - 1) <= 0x20) end -= 1
  return text.slice(start, end)
}

function isSafeHref(value: string): boolean {
  const url = stripUrl(value)
  if (SCHEME_LIKE.test(url)) return HTTPS_SCHEME.test(url)
  return !DOUBLE_SLASH.test(url)
}

type ValueRule = {tag: string | undefined; name: string; message: string; allows: (value: string) => boolean}

const VALUE_RULES: ValueRule[] = [
  {tag: undefined, name: 'style', message: 'style may not use @import or a url() other than data:', allows: isSafeCss},
  {tag: 'a', name: 'href', message: 'href must be same-origin relative or https:', allows: isSafeHref},
  {
    tag: 'a',
    name: 'target',
    message: 'target must be _blank or _self',
    allows: (value) => RELATIVE_TARGETS.includes(asciiLower(value)),
  },
  {tag: 'img', name: 'src', message: 'src must be a data: URL', allows: (value) => DATA_SCHEME.test(stripUrl(value))},
  {tag: 'button', name: 'type', message: 'type must be button', allows: (value) => asciiLower(value) === 'button'},
]

function describeValueProblem(tag: string, name: string, value: string): string | undefined {
  const rule = VALUE_RULES.find((entry) => entry.name === name && (entry.tag === undefined || entry.tag === tag))
  return rule && !rule.allows(value) ? rule.message : undefined
}

function isAllowedAttribute(tag: string, name: string): boolean {
  return GLOBAL_ATTRIBUTES.includes(name) || (TAG_ATTRIBUTES[tag] ?? []).includes(name) || PREFIXED_ATTRIBUTE.test(name)
}

function checkAttribute(tag: string, attribute: HtmlAttribute): string[] {
  const {name, value} = attribute
  if (name.startsWith('on')) return [`<${tag}> may not have the event handler ${preview(name)}`]
  if (!isAllowedAttribute(tag, name)) return [`<${tag}> may not have the attribute ${preview(name)}`]
  const problem = describeValueProblem(tag, name, value)
  return problem ? [`<${tag} ${name}=${preview(value)}>: ${problem}`] : []
}

function findAttribute(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find((attribute) => attribute.name === name)?.value
}

function checkRequired(element: HtmlElement): string[] {
  const tag = element.tagName
  if (tag === 'button' && findAttribute(element, 'type') === undefined) return ['<button> needs type="button"']
  const rel = findAttribute(element, 'rel') ?? ''
  const tokens = asciiLower(rel).split(/[ \t\n\f\r]+/)
  if (tag === 'a' && findAttribute(element, 'href') !== undefined && !tokens.includes('noopener')) {
    return ['<a href> needs a rel that contains noopener']
  }
  return []
}

function checkElement(element: HtmlElement): string[] {
  const tag = element.tagName
  if (element.namespaceURI !== parse5Html.NS.HTML) return [`<${tag}> is not an HTML element`]
  if (!ALLOWED_TAGS.includes(tag)) return [`<${tag}> is not an allowed tag`]
  return [...element.attrs.flatMap((attribute) => checkAttribute(tag, attribute)), ...checkRequired(element)]
}

function checkNode(node: HtmlNode): string[] {
  if ('tagName' in node) return checkElement(node)
  return node.nodeName === '#comment' ? ['comments are not allowed'] : []
}

function findUnsafeHtml(html: string): string[] {
  const violations: string[] = []
  const pending: HtmlNode[] = parseFragment(html).childNodes.toReversed()
  while (violations.length < MAX_VIOLATIONS) {
    const node = pending.pop()
    if (node === undefined) break
    violations.push(...checkNode(node))
    if ('tagName' in node) {
      for (let index = node.childNodes.length - 1; index >= 0; index -= 1) {
        const child = node.childNodes[index]
        if (child) pending.push(child)
      }
    }
  }
  return violations.slice(0, MAX_VIOLATIONS)
}

export function findUnsafeInsertions(overlay: Overlay): CompileError[] {
  return overlay.ops.flatMap((op, index) => {
    if (op.kind !== 'insert') return []
    const path = keyPath(indexPath(keyPath(ROOT_PATH, 'ops'), index), 'html')
    return findUnsafeHtml(op.html).map((message): CompileError => ({path, code: 'unsafe-html', message}))
  })
}
