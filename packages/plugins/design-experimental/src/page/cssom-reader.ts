import {FONT_FAMILY} from '../hints/typeface.js'
import type {ContainerContext, Declaration, Specificity} from '../model/declaration.js'
import {mintFingerprint} from '../model/fingerprint.js'
import type {CssomNode} from '../model/nodes.js'
import type {CssomReader} from '../services/measurer.js'
import {createFaceProbe} from './faces.js'
import {readKeyedElements, type KeyedElement} from './keys.js'
import type {PageElement} from './walk.js'

type View = Window & typeof globalThis

type Declared = {readonly property: string; readonly value: string; readonly important: boolean}

type AuthorRule = {
  readonly selectors: readonly string[]
  readonly declared: readonly Declared[]
  readonly order: number
  readonly sheet: string
}

type Collecting = {readonly view: View; readonly sheet: string; readonly into: AuthorRule[]}

type RuleKey = {readonly kind: 'id' | 'class' | 'tag'; readonly name: string}

type Buckets = Record<RuleKey['kind'], Map<string, AuthorRule[]>>

type RuleIndex = {
  readonly any: readonly AuthorRule[]
  readonly byId: ReadonlyMap<string, readonly AuthorRule[]>
  readonly byClass: ReadonlyMap<string, readonly AuthorRule[]>
  readonly byTag: ReadonlyMap<string, readonly AuthorRule[]>
}

const TRACKED: readonly string[] = [
  'display',
  'flex-direction',
  'flex-wrap',
  'align-items',
  'align-content',
  'align-self',
  'justify-content',
  'justify-items',
  'justify-self',
  'place-items',
  'place-content',
  'place-self',
  'order',
  'grid-template-columns',
  'grid-template-rows',
  'grid-template-areas',
  'grid-auto-flow',
  'grid-auto-columns',
  'grid-auto-rows',
  'grid-column',
  'grid-row',
  'gap',
  'row-gap',
  'column-gap',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'padding-block',
  'padding-block-start',
  'padding-block-end',
  'padding-inline',
  'padding-inline-start',
  'padding-inline-end',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'margin-block',
  'margin-block-start',
  'margin-block-end',
  'margin-inline',
  'margin-inline-start',
  'margin-inline-end',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'inline-size',
  'block-size',
  'min-inline-size',
  'min-block-size',
  'max-inline-size',
  'max-block-size',
  'aspect-ratio',
  'flex',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'box-sizing',
  'overflow',
  'overflow-x',
  'overflow-y',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'inset-block',
  'inset-inline',
  'translate',
  'transform',
  'z-index',
  'object-fit',
  'object-position',
  'color',
  'background',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'opacity',
  'box-shadow',
  'filter',
  'backdrop-filter',
  'mix-blend-mode',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'border',
  'border-width',
  'border-style',
  'border-color',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-block',
  'border-inline',
  'stroke',
  'stroke-width',
  'outline',
  'outline-width',
  'outline-style',
  'outline-color',
  'outline-offset',
  'font',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variation-settings',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-transform',
  'text-decoration',
  'text-wrap',
  'text-overflow',
  'white-space',
  'container',
  'container-type',
  'container-name',
]

const IMPORTANT = 'important'

const INLINE_SPECIFICITY: Specificity = [1, 0, 0]

const STYLE_ELEMENT = 'a style element of this document, number'

const ADOPTED_SHEET = 'a stylesheet this document adopted, number'

const INLINE_SHEET = 'the style attribute of this element'

const INLINE_SELECTOR = 'this element alone'

const NO_MATCH = 0

const CUSTOM = '--'

const ESCAPE = '\\'

const NAMESPACE = '|'

const COMBINATORS = ' \t\n\r\f>+~'

const CLASS_OR_ID = /([#.])((?:\\.|[^\s#.:>+~,*|="'[\]()\\])+)/u

const TYPE = /^((?:\\.|[^\s#.:>+~,*|="'[\]()\\])+)/u

const HEX_ESCAPE = /\\[0-9a-fA-F]/u

const IDS = /#[\w-]+/gu

const CLASSES = /\.[\w-]+/gu

const ATTRIBUTES = /\[[^\]]*\]/gu

const PSEUDO_CLASSES = /:(?!:)[\w-]+/gu

const PSEUDO_ELEMENTS = /::[\w-]+/gu

const TYPES = /(?:^|[\s>+~])[a-zA-Z][\w-]*/gu

const counted = (selector: string, pattern: RegExp): number => selector.match(pattern)?.length ?? NO_MATCH

const readSpecificity = (selector: string): Specificity => [
  counted(selector, IDS),
  counted(selector, CLASSES) + counted(selector, ATTRIBUTES) + counted(selector, PSEUDO_CLASSES),
  counted(selector, TYPES) + counted(selector, PSEUDO_ELEMENTS),
]

const stronger = (one: Specificity, other: Specificity): Specificity => {
  const [oneIds, oneClasses, oneTypes] = one
  const [otherIds, otherClasses, otherTypes] = other
  if (oneIds !== otherIds) return oneIds > otherIds ? one : other
  if (oneClasses !== otherClasses) return oneClasses > otherClasses ? one : other
  return oneTypes >= otherTypes ? one : other
}

const matches = (element: PageElement, selector: string): boolean => {
  try {
    return element.matches(selector)
  } catch {
    return false
  }
}

const readableRules = (sheet: CSSStyleSheet): readonly CSSRule[] => {
  try {
    return Array.from(sheet.cssRules)
  } catch {
    return []
  }
}

const collectRules = (rules: readonly CSSRule[], collecting: Collecting): void => {
  const {view, into} = collecting
  for (const rule of rules) {
    if (rule instanceof view.CSSMediaRule && !view.matchMedia(rule.conditionText).matches) continue
    if (rule instanceof view.CSSStyleRule) {
      const declared = declaredIn(rule.style)
      if (declared.length > NO_MATCH)
        into.push({
          selectors: rule.selectorText.split(','),
          declared,
          order: into.length,
          sheet: collecting.sheet,
        })
    }
    if (rule instanceof view.CSSGroupingRule) collectRules(Array.from(rule.cssRules), collecting)
  }
}

const sheetName = (sheet: CSSStyleSheet, at: number): string => {
  const node = sheet.ownerNode
  if (sheet.href !== null && sheet.href !== '') return sheet.href
  if (node instanceof HTMLStyleElement) return `${STYLE_ELEMENT} ${String(at)}`
  return `${ADOPTED_SHEET} ${String(at)}`
}

const authorRules = (doc: Document, view: View): readonly AuthorRule[] => {
  const collected: AuthorRule[] = []
  const sheets = [...Array.from(doc.styleSheets), ...doc.adoptedStyleSheets]
  for (const [at, sheet] of sheets.entries())
    collectRules(readableRules(sheet), {view, sheet: sheetName(sheet, at), into: collected})
  return collected
}

const declaredIn = (style: CSSStyleDeclaration): readonly Declared[] => {
  const found: Declared[] = []
  const insistedOn = (property: string): boolean => style.getPropertyPriority(property) === IMPORTANT
  for (const property of TRACKED) {
    const value = style.getPropertyValue(property)
    if (value !== '') found.push({property, value, important: insistedOn(property)})
  }
  for (let index = 0; index < style.length; index += 1) {
    const property = style.item(index)
    if (!property.startsWith(CUSTOM)) continue
    found.push({property, value: style.getPropertyValue(property), important: insistedOn(property)})
  }
  return found
}

type Placed = {
  readonly specificity: Specificity
  readonly order: number
  readonly sheet: string
  readonly selector: string
}

const cascadedFrom = (declared: readonly Declared[], placed: Placed): readonly Declaration[] =>
  declared.map(({property, value, important}) => ({
    property,
    value,
    authored: value,
    ...placed,
    ...(important ? {important} : {}),
  }))

const matchedSpecificity = (element: PageElement, rule: AuthorRule): Specificity | null => {
  const hit = rule.selectors.map((selector) => selector.trim()).filter((selector) => matches(element, selector))
  const [first, ...rest] = hit.map(readSpecificity)
  return first === undefined ? null : rest.reduce(stronger, first)
}

const withoutGroups = (compound: string): string => {
  let plain = ''
  let depth = 0
  for (let index = 0; index < compound.length; index += 1) {
    const char = compound[index] ?? ''
    if (char === ESCAPE) {
      plain += char + (compound[index + 1] ?? '')
      index += 1
    } else if (char === '(' || char === '[') depth += 1
    else if (char === ')' || char === ']') depth = Math.max(0, depth - 1)
    else if (depth === 0) plain += char
  }
  return plain
}

const unescaped = (name: string): string => name.replace(/\\(.)/gu, '$1')

const lastCompound = (selector: string): string => {
  let depth = 0
  let start = 0
  for (let index = 0; index < selector.length; index += 1) {
    const char = selector[index] ?? ''
    if (char === ESCAPE) {
      index += 1
      continue
    }
    if (char === '(' || char === '[') depth += 1
    else if (char === ')' || char === ']') depth = Math.max(0, depth - 1)
    else if (depth === 0 && COMBINATORS.includes(char)) start = index + 1
  }
  return selector.slice(start)
}

const compoundKey = (compound: string): RuleKey | null => {
  if (compound.includes(NAMESPACE)) return null
  const plain = withoutGroups(compound)
  const named = CLASS_OR_ID.exec(plain)
  if (named !== null) return {kind: named[1] === '#' ? 'id' : 'class', name: unescaped(named[2] ?? '')}
  const typed = TYPE.exec(plain)
  return typed === null ? null : {kind: 'tag', name: unescaped(typed[1] ?? '').toLowerCase()}
}

const keyFor = (selector: string): RuleKey | null =>
  HEX_ESCAPE.test(selector) ? null : compoundKey(lastCompound(selector.trim()))

const under = (bucket: Map<string, AuthorRule[]>, name: string, rule: AuthorRule): void => {
  const held = bucket.get(name)
  if (held === undefined) bucket.set(name, [rule])
  else held.push(rule)
}

const place = (rule: AuthorRule, buckets: Buckets, any: AuthorRule[]): void => {
  const keys = rule.selectors.map(keyFor)
  if (keys.some((key) => key === null)) {
    any.push(rule)
    return
  }
  for (const key of keys) if (key !== null) under(buckets[key.kind], key.name, rule)
}

const indexRules = (rules: readonly AuthorRule[]): RuleIndex => {
  const buckets: Buckets = {id: new Map(), class: new Map(), tag: new Map()}
  const any: AuthorRule[] = []
  for (const rule of rules) place(rule, buckets, any)
  return {any, byId: buckets.id, byClass: buckets.class, byTag: buckets.tag}
}

const candidateRules = (index: RuleIndex, element: PageElement): readonly AuthorRule[] => {
  const picked = new Set<AuthorRule>(index.any)
  const take = (held: readonly AuthorRule[] | undefined) => {
    for (const rule of held ?? []) picked.add(rule)
  }
  take(index.byTag.get(element.tagName.toLowerCase()))
  if (element.id !== '') take(index.byId.get(element.id))
  for (const name of element.classList) take(index.byClass.get(name))
  return [...picked].toSorted((one, other) => one.order - other.order)
}

const readDeclarations = (element: PageElement, index: RuleIndex, inlineOrder: number): readonly Declaration[] => {
  const cascaded = candidateRules(index, element).flatMap((rule) => {
    const specificity = matchedSpecificity(element, rule)
    return specificity === null
      ? []
      : cascadedFrom(rule.declared, {
          specificity,
          order: rule.order,
          sheet: rule.sheet,
          selector: rule.selectors.map((selector) => selector.trim()).join(', '),
        })
  })
  return [
    ...cascaded,
    ...cascadedFrom(declaredIn(element.style), {
      specificity: INLINE_SPECIFICITY,
      order: inlineOrder,
      sheet: INLINE_SHEET,
      selector: INLINE_SELECTOR,
    }),
  ]
}

const VARIABLE = /var\(\s*(--[^\s,)]+)/gu

const namedIn = (declarations: readonly Declaration[]): readonly string[] => [
  ...new Set(
    declarations.flatMap((declaration) => [
      ...(declaration.property.startsWith(CUSTOM) ? [declaration.property] : []),
      ...Array.from(declaration.value.matchAll(VARIABLE), (found) => found[1] ?? ''),
    ]),
  ),
]

const readVariables = (input: {
  readonly computed: CSSStyleDeclaration
  readonly declarations: readonly Declaration[]
}): Readonly<Record<string, string>> => {
  const read: Record<string, string> = {}
  for (const name of namedIn(input.declarations)) {
    const value = input.computed.getPropertyValue(name).trim()
    if (value !== '') read[name] = value
  }
  return read
}

const readProperties = (computed: CSSStyleDeclaration): Readonly<Record<string, string>> => {
  const read: Record<string, string> = {}
  for (const property of TRACKED) {
    const value = computed.getPropertyValue(property)
    if (value !== '') read[property] = value
  }
  return read
}

const ownContainer = (computed: CSSStyleDeclaration): ContainerContext | null => {
  const type = computed.getPropertyValue('container-type')
  if (type !== 'inline-size' && type !== 'size') return null
  const name = computed.getPropertyValue('container-name')
  return {name: name === '' || name === 'none' ? null : name, type}
}

const containerAbove = (element: PageElement, view: View): ContainerContext | null => {
  for (let node = element.parentElement; node !== null; node = node.parentElement) {
    const found = ownContainer(view.getComputedStyle(node))
    if (found !== null) return found
  }
  return null
}

export const readCssom: CssomReader = (input) => {
  const view = input.element.ownerDocument.defaultView
  const byKey: Record<string, CssomNode> = {}
  const keyed = readKeyedElements(input.element)
  if (view === null)
    return {
      root: {key: keyed.key, fingerprint: null, declarations: [], properties: {}, container: null, variables: {}},
      byKey,
    }
  const rules = authorRules(input.element.ownerDocument, view)
  const index = indexRules(rules)
  const readFace = createFaceProbe(view)
  const grow = (one: KeyedElement, inherited: ContainerContext | null): CssomNode => {
    const {element} = one
    const computed = view.getComputedStyle(element)
    const container = ownContainer(computed) ?? inherited
    const content = {
      declarations: readDeclarations(element, index, rules.length),
      properties: readProperties(computed),
      container,
    }
    const node: CssomNode = {
      key: one.key,
      fingerprint: mintFingerprint(content),
      ...content,
      variables: readVariables({computed, declarations: content.declarations}),
      face: readFace(computed.getPropertyValue(FONT_FAMILY)),
    }
    byKey[one.key] = node
    for (const child of one.children) grow(child, container)
    return node
  }
  return {root: grow(keyed, containerAbove(input.element, view)), byKey}
}
