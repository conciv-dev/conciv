import type {FrameHandle} from './frame.js'
import {asProbeQuery, rewriteQuery, rewriteSizes, rewriteUnits, sizeish} from './rewrite.js'

const WIDGET = '[data-conciv-root]'
const TARGETS = 'source[media], img[sizes], source[sizes], [style]'

type Written = {original: string; written: string}

type Pass = {
  frame: FrameHandle
  media: WeakMap<object, Written>
  declarations: WeakMap<CSSStyleDeclaration, Written>
  attributes: WeakMap<Element, Map<string, Written>>
  mediaOrder: {owner: object; list: MediaList}[]
  declarationOrder: CSSStyleDeclaration[]
  attributeOrder: {element: Element; name: string}[]
  unreadable: number
}

type Found = {
  pass: Pass
  seen: Set<object>
  media: {owner: object; list: MediaList}[]
  declarations: CSSStyleDeclaration[]
  attributes: {element: Element; name: string}[]
}

export function applySheets(frame: FrameHandle) {
  const pass: Pass = {
    frame,
    media: new WeakMap(),
    declarations: new WeakMap(),
    attributes: new WeakMap(),
    mediaOrder: [],
    declarationOrder: [],
    attributeOrder: [],
    unreadable: 0,
  }
  sweep(pass)
  const restore = () => putBack(pass)
  return Object.assign(restore, {unreadable: () => pass.unreadable})
}

function sweep(pass: Pass) {
  const found: Found = {pass, seen: new Set(), media: [], declarations: [], attributes: []}
  collectRoot(found, document)
  write(found, answer(found))
}

function collectRoot(found: Found, root: Document | ShadowRoot) {
  for (const sheet of Array.from(root.styleSheets)) collectSheet(found, sheet)
  for (const sheet of root.adoptedStyleSheets) collectSheet(found, sheet)
  for (const element of Array.from(root.querySelectorAll(TARGETS))) collectElement(found, element)
}

function collectSheet(found: Found, sheet: CSSStyleSheet) {
  if (found.seen.has(sheet)) return
  found.seen.add(sheet)
  let rules: CSSRule[]
  try {
    rules = Array.from(sheet.cssRules)
  } catch {
    found.pass.unreadable += 1
    return
  }
  collectMedia(found, sheet)
  for (const rule of rules) collectRule(found, rule)
}

function collectRule(found: Found, rule: CSSRule) {
  if (rule instanceof CSSImportRule) {
    collectMedia(found, rule)
    const imported = rule.styleSheet
    if (imported !== null) collectSheet(found, imported)
    return
  }
  if (rule instanceof CSSMediaRule) collectMedia(found, rule)
  const declaration = readDeclaration(rule)
  if (declaration !== null) found.declarations.push(declaration)
  if (rule instanceof CSSGroupingRule || rule instanceof CSSKeyframesRule)
    for (const child of Array.from(rule.cssRules)) collectRule(found, child)
}

function collectMedia(found: Found, owner: CSSImportRule | CSSMediaRule | CSSStyleSheet) {
  const list = owner.media
  if (!sizeish(list.mediaText)) return
  found.media.push({owner, list})
}

function collectElement(found: Found, element: Element) {
  if (element.closest(WIDGET) !== null) return
  if (element instanceof HTMLElement || element instanceof SVGElement) found.declarations.push(element.style)
  for (const name of ['media', 'sizes']) if (element.hasAttribute(name)) found.attributes.push({element, name})
}

function readDeclaration(rule: CSSRule) {
  if (rule instanceof CSSStyleRule) return rule.style
  if (rule instanceof CSSKeyframeRule) return rule.style
  if (rule instanceof CSSFontFaceRule) return rule.style
  return null
}

function answer(found: Found) {
  const leaves = new Set<string>()
  const harvest = (leaf: string) => {
    leaves.add(leaf)
    return false
  }
  for (const target of found.media) rewriteQuery(target.list.mediaText, harvest)
  for (const target of found.attributes) {
    const value = target.element.getAttribute(target.name) ?? ''
    if (target.name === 'media') rewriteQuery(value, harvest)
    else rewriteSizes(value, harvest, found.pass.frame.size())
  }
  const answers = new Map<string, boolean>()
  for (const leaf of leaves) answers.set(leaf, found.pass.frame.probe(asProbeQuery(leaf)))
  return answers
}

function write(found: Found, answers: Map<string, boolean>) {
  const matches = (leaf: string) => answers.get(leaf) ?? false
  writeMedia(found, matches)
  writeDeclarations(found)
  writeAttributes(found, matches)
}

function writeMedia(found: Found, matches: (leaf: string) => boolean) {
  for (const target of found.media) {
    const text = target.list.mediaText
    if (found.pass.media.get(target.owner)?.written === text) continue
    const next = rewriteQuery(text, matches)
    if (next === text) continue
    target.list.mediaText = next
    found.pass.media.set(target.owner, {original: text, written: target.list.mediaText})
    found.pass.mediaOrder.push(target)
  }
}

function writeDeclarations(found: Found) {
  for (const declaration of found.declarations) {
    const text = declaration.cssText
    if (found.pass.declarations.get(declaration)?.written === text) continue
    const next = rewriteUnits(text)
    if (next === text) continue
    declaration.cssText = next
    found.pass.declarations.set(declaration, {original: text, written: declaration.cssText})
    found.pass.declarationOrder.push(declaration)
  }
}

function writeAttributes(found: Found, matches: (leaf: string) => boolean) {
  const size = found.pass.frame.size()
  for (const target of found.attributes) {
    const value = target.element.getAttribute(target.name) ?? ''
    if (found.pass.attributes.get(target.element)?.get(target.name)?.written === value) continue
    const next = target.name === 'media' ? rewriteQuery(value, matches) : rewriteSizes(value, matches, size)
    if (next === value) continue
    target.element.setAttribute(target.name, next)
    const held = found.pass.attributes.get(target.element) ?? new Map<string, Written>()
    held.set(target.name, {original: value, written: target.element.getAttribute(target.name) ?? next})
    found.pass.attributes.set(target.element, held)
    found.pass.attributeOrder.push(target)
  }
}

function putBack(pass: Pass) {
  putBackMedia(pass)
  putBackDeclarations(pass)
  putBackAttributes(pass)
  pass.mediaOrder.length = 0
  pass.declarationOrder.length = 0
  pass.attributeOrder.length = 0
}

function putBackMedia(pass: Pass) {
  for (const target of pass.mediaOrder) {
    const kept = pass.media.get(target.owner)
    if (kept !== undefined && target.list.mediaText === kept.written) target.list.mediaText = kept.original
  }
}

function putBackDeclarations(pass: Pass) {
  for (const declaration of pass.declarationOrder) {
    const kept = pass.declarations.get(declaration)
    if (kept !== undefined && declaration.cssText === kept.written) declaration.cssText = kept.original
  }
}

function putBackAttributes(pass: Pass) {
  for (const target of pass.attributeOrder) {
    const kept = pass.attributes.get(target.element)?.get(target.name)
    if (kept !== undefined && target.element.getAttribute(target.name) === kept.written)
      target.element.setAttribute(target.name, kept.original)
  }
}
