import type {Box} from '../model/geometry.js'
import type {Drawn} from '../hints/typeface.js'
import type {PageClaim, PageStamp} from './stamps.js'
import type {CssomNode, DomNode, Mark} from '../model/nodes.js'
import type {ContainerContext, Declaration} from '../model/declaration.js'
import {type Fingerprint, PAGE_REPLY_LIMIT, type Unserved} from '../model/tree.js'
import {
  type Measurement,
  type Place,
  type SaidDeclaration,
  type StatedCssom,
  type StatedDom,
  type StatedInterval,
  UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO,
  WholeCssomSchema,
  WholeDomSchema,
  type WholeReading,
} from './measurement.js'

type FlatDom = {
  readonly key: string
  readonly fingerprint: Fingerprint | null
  readonly tag: string
  readonly box: Box
  readonly text: string | null
  readonly textBoxes: readonly Box[] | null
  readonly rendered: string | null
  readonly marks: readonly Mark[]
  readonly role: string | null
  readonly label: string | null
  readonly children: readonly string[]
}

type FlatCssom = {
  readonly key: string
  readonly fingerprint: Fingerprint | null
  readonly declarations: readonly Declaration[]
  readonly properties: Readonly<Record<string, string>>
  readonly container: ContainerContext | null
  readonly variables?: Readonly<Record<string, string>>
  readonly face?: Drawn
}

export type WholeRead =
  | {readonly read: 'whole'; readonly readings: readonly WholeReading[]}
  | {readonly read: 'unstated'; readonly detail: string}

const KEY_ALONE = 1

const SEPARATOR = 1

const NOTHING = 0

const UNSAID = 'the page sent a width stating only part of a node it had never stated whole'

const ROOTLESS = 'the page sent a width whose root element it never stated'

const TANGLED = 'the page sent a width whose elements enclose one another'

const UNPLACED = 'the page sent a declaration whose place the reply never stated'

const NOTHING_CLAIMED: readonly PageClaim[] = []

const NOTHING_PLACED: readonly Place[] = []

const alike = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other)

const flatDom = (root: DomNode): ReadonlyMap<string, FlatDom> => {
  const held = new Map<string, FlatDom>()
  const visit = (node: DomNode): void => {
    held.set(node.key, {
      key: node.key,
      fingerprint: node.fingerprint,
      tag: node.tag,
      box: node.box,
      text: node.text,
      textBoxes: node.textBoxes,
      rendered: node.rendered,
      marks: node.marks,
      role: node.role,
      label: node.label,
      children: node.children.map((child) => child.key),
    })
    for (const child of node.children) visit(child)
  }
  visit(root)
  return held
}

const flatCssom = (nodes: readonly CssomNode[]): ReadonlyMap<string, FlatCssom> =>
  new Map(nodes.map((node) => [node.key, node]))

const statedDom = (now: FlatDom, before: FlatDom | undefined): StatedDom | null => {
  if (before === undefined) return now
  const said: StatedDom = {
    key: now.key,
    ...(alike(now.fingerprint, before.fingerprint) ? {} : {fingerprint: now.fingerprint}),
    ...(now.tag === before.tag ? {} : {tag: now.tag}),
    ...(alike(now.box, before.box) ? {} : {box: now.box}),
    ...(now.text === before.text ? {} : {text: now.text}),
    ...(alike(now.textBoxes, before.textBoxes) ? {} : {textBoxes: now.textBoxes}),
    ...(now.rendered === before.rendered ? {} : {rendered: now.rendered}),
    ...(alike(now.marks, before.marks) ? {} : {marks: now.marks}),
    ...(now.role === before.role ? {} : {role: now.role}),
    ...(now.label === before.label ? {} : {label: now.label}),
    ...(alike(now.children, before.children) ? {} : {children: now.children}),
  }
  return Object.keys(said).length === KEY_ALONE ? null : said
}

const statedCssom = (now: FlatCssom, before: FlatCssom | undefined): StatedCssom | null => {
  if (before === undefined)
    return {
      key: now.key,
      fingerprint: now.fingerprint,
      declarations: now.declarations,
      properties: now.properties,
      container: now.container,
      ...(now.variables === undefined ? {} : {variables: now.variables}),
      ...(now.face === undefined ? {} : {face: now.face}),
    }
  const moved = Object.fromEntries(
    Object.entries(now.properties).filter(([name, value]) => before.properties[name] !== value),
  )
  const dropped = Object.keys(before.properties).filter((name) => !(name in now.properties))
  const said: StatedCssom = {
    key: now.key,
    ...(alike(now.fingerprint, before.fingerprint) ? {} : {fingerprint: now.fingerprint}),
    ...(alike(now.declarations, before.declarations) ? {} : {declarations: now.declarations}),
    ...(Object.keys(moved).length === NOTHING ? {} : {properties: moved}),
    ...(dropped.length === NOTHING ? {} : {dropped}),
    ...(alike(now.container, before.container) ? {} : {container: now.container}),
    ...(alike(now.variables, before.variables) ? {} : {variables: now.variables}),
    ...(alike(now.face, before.face) ? {} : {face: now.face}),
  }
  return Object.keys(said).length === KEY_ALONE ? null : said
}

const goneFrom = (before: ReadonlyMap<string, FlatDom>, now: ReadonlyMap<string, FlatDom>): readonly string[] =>
  [...before.keys()].filter((key) => !now.has(key))

const sized = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length

const stateEach = (readings: readonly WholeReading[]): readonly StatedInterval[] => {
  let beforeDom: ReadonlyMap<string, FlatDom> = new Map()
  let beforeCssom: ReadonlyMap<string, FlatCssom> = new Map()
  let beforeStamps: readonly PageStamp[] | null = null
  let beforeClaims: readonly PageClaim[] | null = null
  return readings.map((reading) => {
    const nowDom = flatDom(reading.dom)
    const nowCssom = flatCssom(reading.cssom)
    const said: StatedInterval = {
      width: reading.width,
      interval: reading.interval,
      taken: reading.taken,
      root: reading.dom.key,
      dom: [...nowDom.values()].flatMap((node) => {
        const one = statedDom(node, beforeDom.get(node.key))
        return one === null ? [] : [one]
      }),
      cssom: [...nowCssom.values()].flatMap((node) => {
        const one = statedCssom(node, beforeCssom.get(node.key))
        return one === null ? [] : [one]
      }),
      gone: goneFrom(beforeDom, nowDom),
      ...(alike(beforeStamps, reading.stamps) ? {} : {stamps: reading.stamps}),
      ...(alike(beforeClaims, reading.claims) ? {} : {claims: reading.claims}),
    }
    beforeDom = nowDom
    beforeCssom = nowCssom
    beforeStamps = reading.stamps
    beforeClaims = reading.claims
    return said
  })
}

const saidAt = (declaration: SaidDeclaration): string => JSON.stringify([declaration.sheet, declaration.selector])

const placedIn = (
  declarations: readonly SaidDeclaration[],
  at: Map<string, number>,
  places: Place[],
): readonly SaidDeclaration[] =>
  declarations.map((declaration) => {
    const {sheet, selector, ...rest} = declaration
    if (sheet === undefined && selector === undefined) return declaration
    const key = saidAt(declaration)
    const held = at.get(key)
    if (held !== undefined) return {...rest, place: held}
    const made = places.length
    at.set(key, made)
    places.push({...(sheet === undefined ? {} : {sheet}), ...(selector === undefined ? {} : {selector})})
    return {...rest, place: made}
  })

const placesSaidOnce = (measured: readonly StatedInterval[]): readonly StatedInterval[] => {
  const at = new Map<string, number>()
  const places: Place[] = []
  const said = measured.map((interval) => ({
    ...interval,
    cssom: interval.cssom.map((node) =>
      node.declarations === undefined ? node : {...node, declarations: placedIn(node.declarations, at, places)},
    ),
  }))
  const [first, ...rest] = said
  return first === undefined || places.length === NOTHING ? said : [{...first, places}, ...rest]
}

export const statedIntervals = (input: {
  readonly readings: readonly WholeReading[]
  readonly refusals: readonly Unserved[]
  readonly probes: number
  readonly budget: number
  readonly instead: number | null
}): Measurement => {
  const stated = stateEach(input.readings)
  const sizes: number[] = []
  let spent = NOTHING
  for (const one of stated) {
    const size = sized(one) + (sizes.length === NOTHING ? NOTHING : SEPARATOR)
    if (spent + size > input.budget) break
    spent += size
    sizes.push(size)
  }
  const {instead, probes} = input
  for (;;) {
    const notices = new Map(input.refusals.map((one) => [one.width, one]))
    for (const {width} of stated.slice(sizes.length)) notices.set(width, {width, instead, reason: PAGE_REPLY_LIMIT})
    const unserved = [...notices.values()]
    if (spent + sized({measured: [], unserved, probes}) <= input.budget) {
      const kept = stated.slice(NOTHING, sizes.length)
      const once = placesSaidOnce(kept)
      return {measured: sized(once) < sized(kept) ? once : kept, unserved, probes}
    }
    const removed = sizes.pop()
    if (removed === undefined) throw new RangeError('the page reply cannot fit even the notices for the omitted widths')
    spent -= removed
  }
}

const wholeDom = (said: StatedDom, before: FlatDom | undefined): FlatDom | null => {
  const whole = WholeDomSchema.safeParse({...UNSTATED_BEFORE_ANY_INTERVAL_SAYS_SO, ...before, ...said})
  return whole.success ? whole.data : null
}

const mergedProperties = (input: {
  readonly properties: Readonly<Record<string, string>> | undefined
  readonly dropped: readonly string[] | undefined
  readonly before: FlatCssom | undefined
}): Readonly<Record<string, string>> | undefined => {
  if (input.properties === undefined && input.before === undefined) return undefined
  const dropped = input.dropped ?? []
  const kept = Object.entries(input.before?.properties ?? {}).filter(([name]) => !dropped.includes(name))
  return {...Object.fromEntries(kept), ...input.properties}
}

const spoken = (said: SaidDeclaration, places: readonly Place[]): Declaration | null => {
  const {place, ...rest} = said
  if (place === undefined) return rest
  const held = places[place]
  return held === undefined ? null : {...rest, ...held}
}

const wholeCssom = (said: StatedCssom, before: FlatCssom | undefined, places: readonly Place[]): FlatCssom | null => {
  const {dropped, declarations, ...stated} = said
  const read = (declarations ?? []).map((one) => spoken(one, places))
  if (read.includes(null)) return null
  const whole = WholeCssomSchema.safeParse({
    ...before,
    ...stated,
    ...(declarations === undefined ? {} : {declarations: read.filter((one) => one !== null)}),
    properties: mergedProperties({properties: stated.properties, dropped, before}),
  })
  return whole.success ? whole.data : null
}

const grownDom = (input: {
  readonly key: string
  readonly held: ReadonlyMap<string, FlatDom>
  readonly within: ReadonlySet<string>
}): DomNode | null => {
  const flat = input.held.get(input.key)
  if (flat === undefined || input.within.has(input.key)) return null
  const within = new Set([...input.within, input.key])
  const children: DomNode[] = []
  for (const key of flat.children) {
    const child = grownDom({key, held: input.held, within})
    if (child === null) return null
    children.push(child)
  }
  return {
    key: flat.key,
    fingerprint: flat.fingerprint,
    tag: flat.tag,
    box: flat.box,
    text: flat.text,
    textBoxes: flat.textBoxes,
    rendered: flat.rendered,
    marks: flat.marks,
    role: flat.role,
    label: flat.label,
    children,
  }
}

const unplaced = (said: StatedCssom, places: readonly Place[]): boolean =>
  (said.declarations ?? []).some((one) => one.place !== undefined && places[one.place] === undefined)

const applied = (
  interval: StatedInterval,
  dom: Map<string, FlatDom>,
  cssom: Map<string, FlatCssom>,
  places: readonly Place[],
): string | null => {
  for (const key of interval.gone) {
    dom.delete(key)
    cssom.delete(key)
  }
  for (const said of interval.dom) {
    const node = wholeDom(said, dom.get(said.key))
    if (node === null) return `${UNSAID}: ${said.key}`
    dom.set(said.key, node)
  }
  for (const said of interval.cssom) {
    const node = wholeCssom(said, cssom.get(said.key), places)
    if (node === null) return `${unplaced(said, places) ? UNPLACED : UNSAID}: ${said.key}`
    cssom.set(said.key, node)
  }
  return null
}

type Carried = {
  readonly stamps: readonly PageStamp[] | null
  readonly claims: readonly PageClaim[]
  readonly places: readonly Place[]
}

const NOTHING_CARRIED: Carried = {stamps: null, claims: NOTHING_CLAIMED, places: NOTHING_PLACED}

const carried = (interval: StatedInterval, held: Carried): Carried => ({
  stamps: interval.stamps ?? held.stamps,
  claims: interval.claims ?? held.claims,
  places: interval.places ?? held.places,
})

export const wholeIntervals = (intervals: readonly StatedInterval[]): WholeRead => {
  const dom = new Map<string, FlatDom>()
  const cssom = new Map<string, FlatCssom>()
  let held = NOTHING_CARRIED
  const readings: WholeReading[] = []
  for (const interval of intervals) {
    held = carried(interval, held)
    const unsaid = applied(interval, dom, cssom, held.places)
    if (unsaid !== null) return {read: 'unstated', detail: unsaid}
    if (held.stamps === null) return {read: 'unstated', detail: `${UNSAID}: ${interval.root}`}
    const root = grownDom({key: interval.root, held: dom, within: new Set()})
    if (root === null)
      return {read: 'unstated', detail: `${dom.has(interval.root) ? TANGLED : ROOTLESS}: ${interval.root}`}
    readings.push({
      width: interval.width,
      interval: interval.interval,
      taken: interval.taken,
      dom: root,
      cssom: [...cssom.values()],
      stamps: held.stamps,
      claims: held.claims,
    })
  }
  return {read: 'whole', readings}
}
