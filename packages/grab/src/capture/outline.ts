import {buildAnchor} from './anchor.js'
import {
  inputType,
  isEditableHost,
  isElement,
  isFieldElement,
  isHiddenInput,
  readFieldValues,
  sensitiveReasons,
  type SensitiveReason,
} from './fields.js'
import {bump, byteLength, capText, collapse, countSensitiveIn, type Scrubber, type Tally} from './redact.js'
import type {Anchor} from './schema.js'

export type SensitiveEntry = {anchor: Anchor; reason: SensitiveReason}

export type OutlineContext = {
  doc: Document
  scrub: Scrubber
  tally: Tally
  sensitive: SensitiveEntry[]
  budget: {remaining: number}
}

const TEXT_NODE_MAX = 120
const ATTRIBUTE_MAX = 200
const SENSITIVE_MAX = 100
const DEPTH_MAX = 64
const SKIPPED_TAGS = [
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'math',
  'head',
  'link',
  'meta',
  'title',
  'base',
  'datalist',
  'object',
  'embed',
]
const VOID_TAGS = ['input', 'img', 'br', 'hr', 'area', 'col', 'source', 'track', 'wbr']
const FIELD_TAGS = ['input', 'select', 'textarea', 'button']
const URL_ATTRIBUTES = ['href', 'src']
const GENERAL_ATTRIBUTES = ['id', 'class', 'role', 'aria-label', 'title', 'lang']
const FIELD_ATTRIBUTES = ['type', 'name', 'placeholder', 'autocomplete']
const SECRET_ATTRIBUTE_TAGS = ['input', 'textarea', 'select']

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttribute(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;')
}

function take(ctx: OutlineContext, chunk: string): string {
  ctx.budget.remaining -= byteLength(chunk)
  return chunk
}

function attributeNames(tag: string): string[] {
  const names = [...GENERAL_ATTRIBUTES]
  if (FIELD_TAGS.includes(tag)) names.push(...FIELD_ATTRIBUTES)
  if (tag === 'form' || tag === 'iframe') names.push('name')
  if (tag === 'img') names.push('alt', 'src')
  if (tag === 'iframe') names.push('src')
  if (tag === 'label') names.push('for')
  if (tag === 'a' || tag === 'area') names.push('href')
  return names
}

function readAttribute(element: Element, name: string, ctx: OutlineContext): string {
  const raw = element.getAttribute(name)
  if (raw === null || raw === '') return ''
  const cleaned = URL_ATTRIBUTES.includes(name) ? ctx.scrub.href(raw) : ctx.scrub.text(collapse(raw))
  return capText(cleaned, ATTRIBUTE_MAX)
}

function serialiseAttributes(element: Element, ctx: OutlineContext): string {
  const tag = element.localName
  const parts = attributeNames(tag).flatMap((name) => {
    const value = readAttribute(element, name, ctx)
    return value === '' ? [] : [` ${name}="${escapeAttribute(value)}"`]
  })
  if (isEditableHost(element)) parts.push(' contenteditable')
  return parts.join('')
}

function noteSensitive(element: Element, ctx: OutlineContext): void {
  if (ctx.sensitive.length >= SENSITIVE_MAX) return
  const reasons = sensitiveReasons(element)
  if (reasons.length === 0) return
  const anchor = buildAnchor(ctx.doc, element, ctx.scrub)
  for (const reason of reasons) ctx.sensitive.push({anchor, reason})
}

function countFieldValues(element: Element, ctx: OutlineContext): void {
  const values = readFieldValues(element)
  if (values.length === 0) return
  const isPassword = element.localName === 'input' && inputType(element) === 'password'
  bump(ctx.tally, isPassword ? 'password' : 'form-value', values.length)
  for (const value of values) countSensitiveIn(ctx.tally, value)
}

function serialiseText(raw: string, ctx: OutlineContext): string {
  const collapsed = collapse(raw)
  if (collapsed === '') return ''
  const cleaned = collapse(ctx.scrub.text(collapsed))
  if (cleaned === '') return ''
  return take(ctx, escapeText(capText(cleaned, TEXT_NODE_MAX)))
}

function serialiseChildren(element: Element, ctx: OutlineContext, depth: number): string {
  const parts: string[] = []
  for (const child of Array.from(element.childNodes)) {
    if (ctx.budget.remaining <= 0) break
    if (isElement(child)) parts.push(serialiseElement(child, ctx, depth + 1))
    else if (child.nodeType === 3) parts.push(serialiseText(child.nodeValue ?? '', ctx))
  }
  return parts.join('')
}

export function serialiseElement(element: Element, ctx: OutlineContext, depth = 0): string {
  const tag = element.localName
  if (ctx.budget.remaining <= 0 || SKIPPED_TAGS.includes(tag) || element.hasAttribute('hidden')) return ''
  noteSensitive(element, ctx)
  if (isHiddenInput(element)) {
    bump(ctx.tally, 'hidden-input')
    return ''
  }
  if (SECRET_ATTRIBUTE_TAGS.includes(tag) || isEditableHost(element)) countFieldValues(element, ctx)
  const open = take(ctx, `<${tag}${serialiseAttributes(element, ctx)}>`)
  if (VOID_TAGS.includes(tag)) return open
  const closed = `</${tag}>`
  if (isFieldElement(element) || tag === 'iframe' || depth >= DEPTH_MAX) return `${open}${take(ctx, closed)}`
  return `${open}${serialiseChildren(element, ctx, depth)}${take(ctx, closed)}`
}
