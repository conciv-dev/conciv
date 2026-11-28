import {Context, Effect, Layer, Result} from 'effect'
import type {EvlogError} from 'evlog'
import {designErrors} from '../errors/errors.js'
import type {Box} from '../model/design.js'
import type {Tolerances} from '../tolerances.js'
import {CascadeMachine} from './cascade-machine.js'
import type {LiveMachine} from './live-machine.js'
import {readableRules} from './mirror.js'
import type {
  Clip,
  Confirmed,
  Declarations,
  RawElement,
  RawField,
  RawGlyphs,
  RawLine,
  RawLines,
  RawPage,
  RawPicture,
  RawPseudo,
  RawRule,
  RawSheet,
  RawStyle,
  RawThrown,
} from './raw.js'

type View = Window & typeof globalThis

type Walk = {
  readonly view: View
  readonly doc: Document
  readonly plan: CascadeMachine.Plan
  readonly skip: string
  readonly marks: string
  readonly probe: CSSStyleDeclaration
  readonly elements: Record<string, Element>
  readonly walked: {count: number}
}

export type PageRead = {readonly page: RawPage; readonly elements: Readonly<Record<string, Element>>}

export interface PageReaderShape {
  readonly sheets: (doc: Document) => Effect.Effect<readonly RawSheet[]>
  readonly page: (input: {
    readonly doc: Document
    readonly plan: CascadeMachine.Plan
    readonly size: LiveMachine.Size
    readonly skip: string
    readonly errors: readonly RawThrown[]
    readonly fontsLoading: number | null
  }) => Effect.Effect<PageRead, EvlogError>
  readonly stamp: (
    elements: Readonly<Record<string, Element>>,
    stamps: readonly LiveMachine.InstanceStamp[],
  ) => Effect.Effect<void>
}

export const PageReader = Context.Service<PageReaderShape>('@conciv/plugin-design/PageReader')

const KEY_ATTRIBUTE = 'data-conciv-key'
const SITE_ATTRIBUTE = 'data-conciv-site'
const INSTANCE_ATTRIBUTE = 'data-conciv-instance'
const PLACEHOLDER_ATTRIBUTE = 'data-conciv-placeholder'
const MARKS = `[${KEY_ATTRIBUTE}], [${SITE_ATTRIBUTE}]`
const FIBER_PREFIX = '__reactFiber$'
const DRAWN_SHAPES = 'path, polygon, circle'
const PICTURES = 'img, svg'
const VITE_ERROR_OVERLAY = 'vite-error-overlay'
const OVERLAY_MESSAGE = '.message-body'
const DARK_SCHEME = '(prefers-color-scheme: dark)'
const PSEUDOS = ['::before', '::after']
const SIDES = ['top', 'right', 'bottom', 'left'] as const

export const pageReaderLayer = (rules: Tolerances) =>
  Layer.succeed(PageReader)({
    sheets: (doc) => Effect.sync(() => readSheets(doc)),
    page: (input) => readPage(input, rules),
    stamp: (elements, stamps) =>
      Effect.sync(() =>
        stamps.forEach((stamp) => elements[stamp.path]?.setAttribute(INSTANCE_ATTRIBUTE, stamp.instance)),
      ),
  })

function readSheets(doc: Document): RawSheet[] {
  const view = doc.defaultView
  if (view === null) return []
  const sheets = [
    ...[...doc.styleSheets].map((sheet) => ({sheet, adopted: false})),
    ...doc.adoptedStyleSheets.map((sheet) => ({sheet, adopted: true})),
  ]
  return sheets.map(({sheet, adopted}) => {
    const rules = readableRules(sheet)
    const owner = sheetOwner(sheet, view)
    return {
      sheet: {href: sheet.href, viteDevId: owner?.getAttribute('data-vite-dev-id') ?? null, adopted},
      rules: rules.flatMap((rule) => readRule(rule, view)),
      text: rules.map((rule) => rule.cssText).join('\n'),
    }
  })
}

function sheetOwner(sheet: CSSStyleSheet, view: View): Element | null {
  const owner = sheet.ownerNode
  if (owner instanceof view.Element) return owner
  return sheet.parentStyleSheet === null ? null : sheetOwner(sheet.parentStyleSheet, view)
}

function declarations(style: CSSStyleDeclaration): Declarations {
  return Object.fromEntries(
    Array.from({length: style.length}, (_, index) => style.item(index)).map((name) => [
      name,
      {value: style.getPropertyValue(name), important: style.getPropertyPriority(name) === 'important'},
    ]),
  )
}

function readRule(rule: CSSRule, view: View): RawRule[] {
  const inner = (list: CSSRuleList) => [...list].flatMap((each) => readRule(each, view))
  if (rule instanceof view.CSSStyleRule)
    return [
      {kind: 'style', selector: rule.selectorText, declarations: declarations(rule.style), rules: inner(rule.cssRules)},
    ]
  if (rule instanceof view.CSSMediaRule)
    return [
      {
        kind: 'media',
        condition: rule.conditionText,
        matches: view.matchMedia(rule.media.mediaText).matches,
        rules: inner(rule.cssRules),
      },
    ]
  if (rule instanceof view.CSSSupportsRule)
    return [
      {
        kind: 'supports',
        condition: rule.conditionText,
        matches: view.CSS.supports(rule.conditionText),
        rules: inner(rule.cssRules),
      },
    ]
  if (rule instanceof view.CSSContainerRule)
    return [{kind: 'container', condition: rule.conditionText, matches: false, rules: inner(rule.cssRules)}]
  if (rule instanceof view.CSSLayerBlockRule) return [{kind: 'layer', name: rule.name, rules: inner(rule.cssRules)}]
  if (rule instanceof view.CSSLayerStatementRule) return [{kind: 'layers', names: [...rule.nameList]}]
  if (rule instanceof view.CSSImportRule) {
    const matches = rule.media.mediaText === '' || view.matchMedia(rule.media.mediaText).matches
    const rules =
      rule.styleSheet === null ? null : readableRules(rule.styleSheet).flatMap((each) => readRule(each, view))
    return [{kind: 'import', layer: rule.layerName, matches, rules}]
  }
  if (rule instanceof view.CSSNestedDeclarations) return [{kind: 'nested', declarations: declarations(rule.style)}]
  return []
}

function readPage(
  input: Parameters<PageReaderShape['page']>[0],
  rules: Tolerances,
): Effect.Effect<PageRead, EvlogError> {
  const {doc, plan, size} = input
  return Effect.gen(function* () {
    const view = doc.defaultView
    if (view === null) return yield* Effect.fail(designErrors.PAGE({detail: 'the measured document has no window'}))
    const walk: Walk = {
      view,
      doc,
      plan,
      skip: input.skip,
      marks: MARKS,
      probe: doc.createElement('span').style,
      elements: {},
      walked: {count: 0},
    }
    const children = yield* collect(doc.documentElement, '', null, walk, rules)
    const root = {...readElement(doc.documentElement, {path: '', inheritedSite: null}, walk), children}
    const overlay = doc.querySelector(VITE_ERROR_OVERLAY)
    const page: RawPage = {
      route: doc.location.pathname + doc.location.search,
      width: size.width,
      height: size.height,
      innerWidth: view.innerWidth,
      scrollWidth: doc.scrollingElement?.scrollWidth ?? 0,
      bodyHeight: doc.body.scrollHeight,
      edges: [...doc.body.querySelectorAll('*')].flatMap((element) => {
        const style = view.getComputedStyle(element)
        const marginBottom = Number.parseFloat(style.marginBottom)
        if (!(marginBottom > 0)) return []
        const bottom = element.getBoundingClientRect().bottom + view.scrollY
        return [{bottom, marginBottom, fixed: style.position === 'fixed'}]
      }),
      rootFontSize: Number.parseFloat(view.getComputedStyle(doc.documentElement).fontSize) || 0,
      dark: view.matchMedia(DARK_SCHEME).matches,
      bodyChildren: doc.body.children.length,
      overlay: overlay === null ? null : (overlay.shadowRoot?.querySelector(OVERLAY_MESSAGE)?.textContent ?? ''),
      canvases: [...doc.querySelectorAll('canvas')].map((canvas) => rectBox(canvas.getBoundingClientRect())),
      root,
      errors: input.errors,
      fontsLoading: input.fontsLoading,
    }
    return {page, elements: walk.elements}
  })
}

function collect(
  element: Element,
  path: string,
  site: string | null,
  walk: Walk,
  rules: Tolerances,
): Effect.Effect<RawElement[]> {
  const light = [...element.children].map((child, index) => ({child, at: `${path}/${index + 1}`}))
  const shadow = [...(element.shadowRoot?.children ?? [])].map((child, index) => ({
    child,
    at: `${path}/s/${index + 1}`,
  }))
  return Effect.map(
    Effect.forEach([...light, ...shadow], ({child, at}) =>
      Effect.gen(function* () {
        if (walk.skip !== '' && child.matches(walk.skip)) return []
        walk.walked.count += 1
        if (walk.walked.count % rules.measureChunk === 0) yield* Effect.sleep(0)
        const below = child.getAttribute(SITE_ATTRIBUTE) ?? site
        if (!child.matches(walk.marks)) return yield* collect(child, at, below, walk, rules)
        const children = yield* collect(child, at, below, walk, rules)
        return [{...readElement(child, {path: at, inheritedSite: site}, walk), children}]
      }),
    ),
    (found) => found.flat(),
  )
}

function readElement(
  element: Element,
  at: {readonly path: string; readonly inheritedSite: string | null},
  walk: Walk,
): Omit<RawElement, 'children'> {
  const {view, plan} = walk
  walk.elements[at.path] = element
  const style = view.getComputedStyle(element)
  const site = element.getAttribute(SITE_ATTRIBUTE)
  const siblings = [
    ...(element.parentNode instanceof view.Element || element.parentNode instanceof view.ShadowRoot
      ? element.parentNode.children
      : []),
  ]
  const field = placeheldField(element, view)
  const matched = plan.parts.flatMap((part, index) => (matchesSafely(element, part.text) ? [index] : []))
  const inline = inlineDeclarations(element, view, plan)
  return {
    tag: element.tagName.toLowerCase(),
    key: element.getAttribute(KEY_ATTRIBUTE),
    path: at.path,
    site,
    inheritedSite: at.inheritedSite,
    siteOrdinal:
      site === null ? 0 : siblings.filter((each) => each.getAttribute(SITE_ATTRIBUTE) === site).indexOf(element),
    instance: element.getAttribute(INSTANCE_ATTRIBUTE),
    position: siblings.indexOf(element),
    fiber: Object.entries(element).find(([name]) => name.startsWith(FIBER_PREFIX))?.[1] ?? null,
    role: element.getAttribute('role'),
    label: element.getAttribute('aria-label'),
    classes: [...element.classList],
    placeholderKind: element.getAttribute(PLACEHOLDER_ATTRIBUTE),
    ownText: ownTextNodes(element, view)
      .map((node) => node.textContent ?? '')
      .join(''),
    placeheld: field?.placeholder ?? null,
    placeholderColor: field === null ? null : view.getComputedStyle(field, '::placeholder').color,
    rect: rectBox(element.getBoundingClientRect()),
    scroll: {x: view.scrollX, y: view.scrollY},
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    textRects: ownTextNodes(element, view).map((node) => rectBox(nodeRange(node).getBoundingClientRect())),
    glyphs: glyphNodes(element, walk).map((node) => readGlyphs(node, walk)),
    fields: placeholderFields(element, walk),
    style: readStyle(style),
    pseudos:
      style.position === 'static' ? [] : PSEUDOS.map((pseudo) => readPseudo(view.getComputedStyle(element, pseudo))),
    drawnShape: element.tagName.toLowerCase() === 'svg' && element.querySelector(DRAWN_SHAPES) !== null,
    src: element.getAttribute('src') ?? '',
    picture: readPicture(element, view, walk.doc),
    matched,
    inline,
    confirmed: confirmations({style, matched, inline}, walk),
  }
}

function matchesSafely(element: Element, selector: string): boolean {
  return Result.getOrElse(
    Result.try(() => element.matches(selector)),
    () => false,
  )
}

function inlineDeclarations(element: Element, view: View, plan: CascadeMachine.Plan): Declarations {
  if (!(element instanceof view.HTMLElement || element instanceof view.SVGElement)) return {}
  const style = element.style
  return Object.fromEntries(
    plan.properties
      .flatMap((property) => property.aliases)
      .flatMap((alias) => {
        const value = style.getPropertyValue(alias)
        return value === '' ? [] : [[alias, {value, important: style.getPropertyPriority(alias) === 'important'}]]
      }),
  )
}

function confirmations(
  read: {readonly style: CSSStyleDeclaration; readonly matched: readonly number[]; readonly inline: Declarations},
  walk: Walk,
): Confirmed[] {
  const confirm = (property: string, value: string) => confirms(read.style, property, value, walk)
  const ruled = walk.plan.entries
    .filter((entry) => entry.parts.some((part) => read.matched.includes(part)))
    .flatMap((entry) =>
      entry.declares.map((declare) => ({
        entry: entry.order,
        property: declare.property,
        confirmed: confirm(declare.property, declare.value),
      })),
    )
  const inline = walk.plan.properties.flatMap((property) => {
    const declare = CascadeMachine.declared(read.inline, property.aliases)
    return declare === null
      ? []
      : [
          {
            entry: CascadeMachine.INLINE_ENTRY,
            property: property.property,
            confirmed: confirm(property.property, declare.value),
          },
        ]
  })
  return [...ruled, ...inline]
}

function confirms(style: CSSStyleDeclaration, property: string, value: string, walk: Walk): boolean {
  const computed = style.getPropertyValue(property)
  const resolved = resolveVars(value, style)
  if (resolved === computed) return true
  const expected = normalized(walk.probe, property, computed)
  return expected !== '' && normalized(walk.probe, property, resolved) === expected
}

function resolveVars(value: string, style: CSSStyleDeclaration): string {
  const call = CascadeMachine.varCall(value)
  if (call === null) return value
  const custom = style.getPropertyValue(call.name).trim()
  return resolveVars(`${call.before}${custom === '' ? call.fallback : custom}${call.after}`, style)
}

function normalized(probe: CSSStyleDeclaration, property: string, value: string): string {
  probe.setProperty(property, value)
  const read = probe.getPropertyValue(property)
  probe.removeProperty(property)
  return read
}

function rectBox(rect: DOMRect): Box {
  return {x: rect.left, y: rect.top, w: rect.width, h: rect.height}
}

function nodeRange(node: Text): Range {
  const range = node.ownerDocument.createRange()
  range.selectNodeContents(node)
  return range
}

function ownTextNodes(element: Element, view: View): Text[] {
  return [...element.childNodes].filter(
    (node): node is Text => node instanceof view.Text && (node.textContent ?? '').trim() !== '',
  )
}

function glyphNodes(element: Element, walk: Walk): Text[] {
  return [...element.childNodes].flatMap((node): Text[] => {
    if (node instanceof walk.view.Text) return (node.textContent ?? '').trim() === '' ? [] : [node]
    if (!(node instanceof walk.view.Element) || node.matches(walk.marks)) return []
    return glyphNodes(node, walk)
  })
}

function readGlyphs(node: Text, walk: Walk): RawGlyphs {
  return {
    text: node.textContent ?? '',
    rects: [...nodeRange(node).getClientRects()].map(rectBox),
    clips: clipChain(node.parentElement, walk),
  }
}

function clipChain(element: Element | null, walk: Walk): Clip[] {
  if (element === null || element === walk.doc.body) return []
  const style = walk.view.getComputedStyle(element)
  const clip = {overflowX: style.overflowX, overflowY: style.overflowY, rect: rectBox(element.getBoundingClientRect())}
  return [clip, ...clipChain(element.parentElement, walk)]
}

function placeheldField(element: Element, view: View): HTMLInputElement | HTMLTextAreaElement | null {
  if (!(element instanceof view.HTMLInputElement || element instanceof view.HTMLTextAreaElement)) return null
  return element.value === '' && element.placeholder !== '' ? element : null
}

function placeholderFields(element: Element, walk: Walk): RawField[] {
  const field = placeheldField(element, walk.view)
  const own: RawField[] =
    field === null
      ? []
      : [
          {
            placeholder: field.placeholder,
            rect: rectBox(field.getBoundingClientRect()),
            clientLeft: field.clientLeft,
            clientTop: field.clientTop,
            clientWidth: field.clientWidth,
            clientHeight: field.clientHeight,
          },
        ]
  const nested = [...element.children].flatMap((child) =>
    child.matches(walk.marks) ? [] : placeholderFields(child, walk),
  )
  return [...own, ...nested]
}

function readLine(style: CSSStyleDeclaration, prefix: string): RawLine {
  return {
    width: style.getPropertyValue(`${prefix}-width`),
    style: style.getPropertyValue(`${prefix}-style`),
    color: style.getPropertyValue(`${prefix}-color`),
  }
}

function readLines(style: CSSStyleDeclaration): RawLines {
  return {
    top: readLine(style, 'border-top'),
    right: readLine(style, 'border-right'),
    bottom: readLine(style, 'border-bottom'),
    left: readLine(style, 'border-left'),
    outline: readLine(style, 'outline'),
    boxShadow: style.getPropertyValue('box-shadow'),
  }
}

function readPseudo(style: CSSStyleDeclaration): RawPseudo {
  return {
    ...readLines(style),
    content: style.content,
    position: style.position,
    insets: SIDES.map((side) => style.getPropertyValue(side)),
  }
}

function readStyle(style: CSSStyleDeclaration): RawStyle {
  return {
    ...readLines(style),
    backgroundColor: style.backgroundColor,
    color: style.color,
    fontSize: style.fontSize,
    lineHeight: style.lineHeight,
    fontWeight: style.fontWeight,
    fontFamily: style.fontFamily,
    textAlign: style.textAlign,
    borderTopLeftRadius: style.borderTopLeftRadius,
    position: style.position,
    display: style.display,
    flexDirection: style.flexDirection,
    overflowX: style.overflowX,
    gridTemplateColumns: style.gridTemplateColumns,
    backgroundImage: style.backgroundImage,
    textShadow: style.textShadow,
    filter: style.filter,
    backdropFilter: style.backdropFilter,
    opacity: style.opacity,
  }
}

function readPicture(element: Element, view: View, doc: Document): RawPicture | null {
  const shown = element.matches(PICTURES) ? element : element.querySelector(PICTURES)
  if (shown === null) return null
  if (!(shown instanceof view.HTMLImageElement)) return {tag: 'svg'}
  return {tag: 'img', currentSrc: shown.currentSrc, src: shown.getAttribute('src') ?? '', origin: doc.location.origin}
}
