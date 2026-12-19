import type {FrameHandle} from './frame.js'
import type {Ledger} from './ledger.js'
import {asProbeQuery, rewriteQuery, rewriteSizes, rewriteUnits, sizeish} from './rewrite.js'

const WIDGET = '[data-conciv-root]'
const TARGETS = 'source[media], img[sizes], source[sizes], [style]'
const WATCHING = {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: ['media', 'sizes', 'style'],
}

type Pass = {
  frame: FrameHandle
  ledger: Ledger
  observer: MutationObserver
  roots: Set<Document | ShadowRoot>
  excluded: WeakSet<CSSStyleSheet>
  media: WeakMap<object, string>
  declarations: WeakMap<CSSStyleDeclaration, string>
  attributes: WeakMap<Element, Map<string, string>>
  frozen: Frozen[]
  framed: Framed[]
  unreadable: number
}

type Found = {
  pass: Pass
  seen: Set<object>
  media: {owner: object; list: MediaList}[]
  declarations: CSSStyleDeclaration[]
  attributes: {element: Element; name: string}[]
}

export function applySheets(frame: FrameHandle, ledger: Ledger) {
  const observer = new MutationObserver(() => sweep(pass))
  const pass: Pass = {
    frame,
    ledger,
    observer,
    roots: new Set([document]),
    excluded: new WeakSet(),
    media: new WeakMap(),
    declarations: new WeakMap(),
    attributes: new WeakMap(),
    frozen: [],
    framed: [],
    unreadable: 0,
  }
  excludeWidgets(pass)
  addOpenRoots(pass, document)
  sweep(pass)
  watch(pass)
  return {unreadable: () => pass.unreadable, recheck: () => recheck(pass)}
}

function excludeWidgets(pass: Pass): void {
  for (const host of Array.from(document.querySelectorAll(WIDGET))) {
    const root = host.shadowRoot
    if (root === null) continue
    for (const sheet of root.adoptedStyleSheets) exclude(pass, sheet)
    for (const sheet of Array.from(root.styleSheets)) exclude(pass, sheet)
  }
}

function addOpenRoots(pass: Pass, from: Document | ShadowRoot): void {
  for (const element of Array.from(from.querySelectorAll('*'))) {
    const root = element.shadowRoot
    if (root === null || element.closest(WIDGET) !== null || pass.roots.has(root)) continue
    pass.roots.add(root)
    addOpenRoots(pass, root)
  }
}

function sweep(pass: Pass) {
  const found = startFound(pass)
  for (const root of pass.roots) collectRoot(found, root)
  write(found, answer(found))
}

function sweepRoot(pass: Pass, root: Document | ShadowRoot) {
  const found = startFound(pass)
  collectRoot(found, root)
  write(found, answer(found))
}

function sweepSheet(pass: Pass, sheet: CSSStyleSheet) {
  const found = startFound(pass)
  collectSheet(found, sheet)
  write(found, answer(found))
}

function sweepRule(pass: Pass, rule: CSSRule | undefined) {
  if (rule === undefined) return
  const owner = rule.parentStyleSheet
  if (owner !== null && pass.excluded.has(owner)) return
  const found = startFound(pass)
  collectRule(found, rule)
  write(found, answer(found))
}

function startFound(pass: Pass): Found {
  return {pass, seen: new Set(), media: [], declarations: [], attributes: []}
}

function watch(pass: Pass): void {
  for (const root of pass.roots)
    pass.ledger.apply({kind: 'watch', observer: pass.observer, target: root, options: WATCHING})
  const onLoad = (event: Event) => {
    const target = event.target
    if (target instanceof HTMLLinkElement && target.sheet !== null) sweepSheet(pass, target.sheet)
  }
  pass.ledger.apply({kind: 'listener', target: document, type: 'load', listener: onLoad, capture: true})
  patchRules(pass)
  wrapAdopted(pass, Document.prototype)
  wrapAdopted(pass, ShadowRoot.prototype)
  patchShadowHosts(pass)
}

function patchRules(pass: Pass): void {
  const onSheet = CSSStyleSheet.prototype.insertRule
  const onGroup = CSSGroupingRule.prototype.insertRule
  const replace = CSSStyleSheet.prototype.replace
  const replaceSync = CSSStyleSheet.prototype.replaceSync
  pass.ledger.apply({
    kind: 'descriptor',
    target: CSSStyleSheet.prototype,
    key: 'insertRule',
    next: {
      value: function (this: CSSStyleSheet, text: string, index?: number) {
        const at = onSheet.call(this, text, index)
        sweepRule(pass, readRule(this, at))
        return at
      },
    },
  })
  pass.ledger.apply({
    kind: 'descriptor',
    target: CSSGroupingRule.prototype,
    key: 'insertRule',
    next: {
      value: function (this: CSSGroupingRule, text: string, index?: number) {
        const at = onGroup.call(this, text, index)
        sweepRule(pass, readRule(this, at))
        return at
      },
    },
  })
  pass.ledger.apply({
    kind: 'descriptor',
    target: CSSStyleSheet.prototype,
    key: 'replaceSync',
    next: {
      value: function (this: CSSStyleSheet, text: string) {
        replaceSync.call(this, text)
        sweepSheet(pass, this)
      },
    },
  })
  pass.ledger.apply({
    kind: 'descriptor',
    target: CSSStyleSheet.prototype,
    key: 'replace',
    next: {
      value: function (this: CSSStyleSheet, text: string) {
        return replace.call(this, text).then((sheet) => {
          sweepSheet(pass, this)
          return sheet
        })
      },
    },
  })
}

function readRule(owner: CSSGroupingRule | CSSStyleSheet, at: number) {
  try {
    return owner.cssRules[at]
  } catch {
    return undefined
  }
}

function wrapAdopted(pass: Pass, prototype: Document | ShadowRoot): void {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'adoptedStyleSheets')
  const assign = descriptor?.set
  if (descriptor === undefined || assign === undefined) return
  pass.ledger.apply({
    kind: 'descriptor',
    target: prototype,
    key: 'adoptedStyleSheets',
    next: {
      ...descriptor,
      set(this: Document | ShadowRoot, sheets: CSSStyleSheet[]) {
        assign.call(this, sheets)
        adopted(pass, this)
      },
    },
  })
}

function adopted(pass: Pass, root: Document | ShadowRoot) {
  if (isWidget(root)) {
    for (const sheet of root.adoptedStyleSheets) exclude(pass, sheet)
    return
  }
  for (const sheet of root.adoptedStyleSheets) sweepSheet(pass, sheet)
}

function patchShadowHosts(pass: Pass): void {
  const original = Element.prototype.attachShadow
  pass.ledger.apply({
    kind: 'descriptor',
    target: Element.prototype,
    key: 'attachShadow',
    next: {
      value: function (this: Element, init: ShadowRootInit) {
        const root = original.call(this, init)
        if (this.closest(WIDGET) === null) {
          pass.roots.add(root)
          pass.ledger.apply({kind: 'watch', observer: pass.observer, target: root, options: WATCHING})
          sweepRoot(pass, root)
        }
        return root
      },
    },
  })
}

function isWidget(root: Document | ShadowRoot) {
  return root instanceof ShadowRoot && root.host.closest(WIDGET) !== null
}

function exclude(pass: Pass, sheet: CSSStyleSheet): void {
  pass.excluded.add(sheet)
}

function collectRoot(found: Found, root: Document | ShadowRoot) {
  if (isWidget(root)) {
    for (const sheet of root.adoptedStyleSheets) exclude(found.pass, sheet)
    return
  }
  for (const sheet of Array.from(root.styleSheets)) collectSheet(found, sheet)
  for (const sheet of root.adoptedStyleSheets) collectSheet(found, sheet)
  for (const element of Array.from(root.querySelectorAll(TARGETS))) collectElement(found, element)
}

function collectSheet(found: Found, sheet: CSSStyleSheet) {
  if (found.seen.has(sheet) || found.pass.excluded.has(sheet)) return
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

type Frozen = {owner: object; list: MediaList; source: string}

type Framed = {element: Element; name: string; source: string}

type Matches = (leaf: string) => boolean

function recheck(pass: Pass): void {
  const answers = probeLeaves(pass)
  const matches: Matches = (leaf) => answers.get(leaf) ?? false
  for (const target of pass.frozen) refreeze({pass, target, matches})
  for (const target of pass.framed) reframe({pass, target, matches})
}

function probeLeaves(pass: Pass): Map<string, boolean> {
  const leaves = new Set<string>()
  const harvest: Matches = (leaf) => {
    leaves.add(leaf)
    return false
  }
  for (const target of pass.frozen) rewriteQuery(target.source, harvest)
  for (const target of pass.framed) askFramed({pass, target, matches: harvest})
  const answers = new Map<string, boolean>()
  for (const leaf of leaves) answers.set(leaf, pass.frame.probe(asProbeQuery(leaf)))
  return answers
}

function askFramed(input: {pass: Pass; target: Framed; matches: Matches}): string {
  const {pass, target, matches} = input
  if (target.name === 'media') return rewriteQuery(target.source, matches)
  return rewriteSizes(target.source, matches, pass.frame.size())
}

function refreeze(input: {pass: Pass; target: Frozen; matches: Matches}): void {
  const {pass, target, matches} = input
  const next = rewriteQuery(target.source, matches)
  if (next === target.list.mediaText) return
  pass.ledger.apply({kind: 'media', list: target.list, next})
  pass.media.set(target.owner, next)
}

function reframe(input: {pass: Pass; target: Framed; matches: Matches}): void {
  const {pass, target} = input
  const next = askFramed(input)
  if (next === (target.element.getAttribute(target.name) ?? '')) return
  pass.ledger.apply({kind: 'attribute', target: target.element, name: target.name, next})
  const held = pass.attributes.get(target.element) ?? new Map<string, string>()
  held.set(target.name, next)
  pass.attributes.set(target.element, held)
}

function writeMedia(found: Found, matches: (leaf: string) => boolean) {
  for (const target of found.media) {
    const text = target.list.mediaText
    if (found.pass.media.get(target.owner) === text) continue
    const next = rewriteQuery(text, matches)
    if (next === text) continue
    found.pass.ledger.apply({kind: 'media', list: target.list, next})
    found.pass.frozen.push({owner: target.owner, list: target.list, source: text})
    found.pass.media.set(target.owner, target.list.mediaText)
  }
}

function writeDeclarations(found: Found) {
  for (const declaration of found.declarations) {
    const text = declaration.cssText
    if (found.pass.declarations.get(declaration) === text) continue
    const next = rewriteUnits(text)
    if (next === text) continue
    found.pass.ledger.apply({kind: 'declaration', target: declaration, next})
    found.pass.declarations.set(declaration, declaration.cssText)
  }
}

function writeAttributes(found: Found, matches: (leaf: string) => boolean) {
  const size = found.pass.frame.size()
  for (const target of found.attributes) {
    const value = target.element.getAttribute(target.name) ?? ''
    if (found.pass.attributes.get(target.element)?.get(target.name) === value) continue
    const next = target.name === 'media' ? rewriteQuery(value, matches) : rewriteSizes(value, matches, size)
    if (next === value) continue
    found.pass.ledger.apply({kind: 'attribute', target: target.element, name: target.name, next})
    found.pass.framed.push({element: target.element, name: target.name, source: value})
    const held = found.pass.attributes.get(target.element) ?? new Map<string, string>()
    held.set(target.name, target.element.getAttribute(target.name) ?? next)
    found.pass.attributes.set(target.element, held)
  }
}
