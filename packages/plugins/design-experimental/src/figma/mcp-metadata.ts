import type {Box} from '../model/geometry.js'
import type {FomKind} from '../model/nodes.js'
import {canonicalName} from '../model/component.js'

export type McpShape = {
  readonly id: string
  readonly kind: FomKind
  readonly name: string
  readonly box: Box
  readonly children: readonly McpShape[]
}

const KINDS: Readonly<Record<string, FomKind>> = {
  canvas: 'frame',
  frame: 'frame',
  section: 'frame',
  group: 'group',
  symbol: 'component',
  'component-set': 'component',
  instance: 'instance',
  text: 'text',
  vector: 'vector',
  line: 'vector',
  star: 'vector',
  polygon: 'vector',
  rectangle: 'vector',
  'rounded-rectangle': 'vector',
  ellipse: 'vector',
  image: 'image',
}

const LAYER_NAMES = [...Object.keys(KINDS), ...Object.values(KINDS)].map(canonicalName)

export const namesLayerKind = (canonical: string): boolean => LAYER_NAMES.includes(canonical.replace(/\d+$/u, ''))

const TAG = /<(?<closing>\/)?(?<tag>[a-z-]+)(?<attributes>[^>]*?)(?<empty>\/)?>/gu

const ATTRIBUTE = /(?<name>[a-z-]+)="(?<value>[^"]*)"/gu

const ENTITIES: Readonly<Record<string, string>> = {
  '&quot;': '"',
  '&apos;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
}

const spelled = (value: string): string => value.replaceAll(/&[a-z]+;/gu, (entity) => ENTITIES[entity] ?? entity)

const attributes = (text: string): Readonly<Record<string, string>> =>
  Object.fromEntries([...text.matchAll(ATTRIBUTE)].map((found) => [found[1] ?? '', spelled(found[2] ?? '')]))

const NO_EXTENT = 0

const statedExtent = (stated: number): number => {
  const px = Math.round(stated)
  return px === NO_EXTENT && stated !== NO_EXTENT ? stated : px
}

const placed = (held: Readonly<Record<string, string>>): Box => ({
  x: Math.round(Number(held.x ?? '0')),
  y: Math.round(Number(held.y ?? '0')),
  w: statedExtent(Number(held.width ?? '0')),
  h: statedExtent(Number(held.height ?? '0')),
})

const measured = (box: Box): boolean =>
  Number.isFinite(box.x) && Number.isFinite(box.y) && Number.isFinite(box.w) && Number.isFinite(box.h)

type Open = {readonly shape: McpShape | null; readonly children: McpShape[]}

const opened = (tag: string, held: Readonly<Record<string, string>>, children: McpShape[]): Open => {
  const id = held.id
  const box = placed(held)
  if (id === undefined || held.hidden === 'true' || !measured(box)) return {shape: null, children}
  return {shape: {id, kind: KINDS[tag] ?? 'group', name: held.name ?? '', box, children}, children}
}

const STANDS_FOR_A_NODE_OF_ITS_OWN: readonly FomKind[] = ['instance', 'component']

const NOTHING_UNDER_IT = 0

export const unexpandedUnder = (shape: McpShape): readonly string[] => {
  if (shape.children.length > NOTHING_UNDER_IT) return shape.children.flatMap(unexpandedUnder)
  return STANDS_FOR_A_NODE_OF_ITS_OWN.includes(shape.kind) ? [shape.id] : []
}

const idsUnder = (shapes: readonly McpShape[]): readonly string[] =>
  shapes.flatMap((shape) => [shape.id, ...idsUnder(shape.children)])

const statedChildren = (shapes: readonly McpShape[], into: Map<string, readonly McpShape[]>): void => {
  for (const shape of shapes) {
    if (shape.children.length > NOTHING_UNDER_IT && !into.has(shape.id)) into.set(shape.id, shape.children)
    statedChildren(shape.children, into)
  }
}

const grafted = (
  shape: McpShape,
  held: ReadonlyMap<string, readonly McpShape[]>,
  above: ReadonlySet<string>,
): McpShape => {
  if (above.has(shape.id)) return shape
  const own = shape.children.length > NOTHING_UNDER_IT ? shape.children : (held.get(shape.id) ?? shape.children)
  const within = new Set([...above, shape.id])
  return {...shape, children: own.map((child) => grafted(child, held, within))}
}

const parsedShapes = (xml: string): readonly McpShape[] => {
  const roots: McpShape[] = []
  const stack: Open[] = []
  const hold = (open: Open): void => {
    if (open.shape === null) return
    const into = stack.at(-1)
    if (into === undefined) roots.push(open.shape)
    else into.children.push(open.shape)
  }
  for (const found of xml.matchAll(TAG)) {
    if (found.groups?.closing === '/') {
      const done = stack.pop()
      if (done !== undefined) hold(done)
      continue
    }
    const open = opened(found.groups?.tag ?? '', attributes(found.groups?.attributes ?? ''), [])
    if (found.groups?.empty === '/') hold(open)
    else stack.push(open)
  }
  while (stack.length > 0) {
    const done = stack.pop()
    if (done !== undefined) hold(done)
  }
  return roots
}

export const readMcpShapes = (xml: string): readonly McpShape[] => {
  const roots = parsedShapes(xml)
  const held = new Map<string, readonly McpShape[]>()
  statedChildren(roots, held)
  const inside = new Set(roots.flatMap((root) => idsUnder(root.children)))
  return roots.filter((root) => !inside.has(root.id)).map((root) => grafted(root, held, new Set()))
}
