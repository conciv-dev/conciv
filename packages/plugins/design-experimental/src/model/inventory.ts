import type {FomPaint} from './paint.js'
import type {Tree, UnreadFact} from './tree.js'
import type {FomKind, FomNode} from './nodes.js'
import type {AccountedRole} from '../tools/schemas.js'

export type AccountedNode = {
  readonly key: string
  readonly parent: string | null
  readonly name: string
  readonly role: AccountedRole
  readonly units: number
}

const NOTHING = 0

const NO_UNITS = 0

const ONE_UNIT = 1

const OPAQUE = 1

const TRANSPARENT = 0

const IMAGE_LAYER = 'image'

const TEXT: FomKind = 'text'

const VECTOR: FomKind = 'vector'

const IMAGE: FomKind = 'image'

const GRAPHIC: AccountedRole = 'graphic'

const GROUP: AccountedRole = 'group'

const INK: UnreadFact = 'ink'

const showsAnythingAtAll = (node: FomNode): boolean => (node.opacity ?? OPAQUE) > TRANSPARENT

const paintShows = (paint: FomPaint): boolean => {
  if (paint.layer === IMAGE_LAYER) return true
  if (paint.layer === 'solid') return paint.color.a > TRANSPARENT
  return paint.stops.some((stop) => stop.color.a > TRANSPARENT)
}

const statesWords = (node: FomNode): boolean => node.kind === TEXT && (node.text?.content ?? '').length > NOTHING

const carriesAnImage = (node: FomNode): boolean => node.fills.some((paint) => paint.layer === IMAGE_LAYER)

const PAINTS_BY_ITS_KIND: readonly FomKind[] = [VECTOR, IMAGE]

const STANDS_FOR_A_NODE_OF_ITS_OWN: readonly FomKind[] = ['instance', 'component']

const paintsOfItsOwn = (node: FomNode): boolean =>
  (showsAnythingAtAll(node) && node.fills.some(paintShows)) ||
  node.stroke !== null ||
  node.effects.length > NOTHING ||
  statesWords(node) ||
  PAINTS_BY_ITS_KIND.includes(node.kind) ||
  carriesAnImage(node)

const drawsOnlyVectors = (node: FomNode): boolean => node.kind === VECTOR && node.children.every(drawsOnlyVectors)

const isGraphicUnit = (node: FomNode): boolean =>
  node.kind === IMAGE ||
  node.kind === VECTOR ||
  carriesAnImage(node) ||
  (node.children.length > NOTHING && node.children.every(drawsOnlyVectors))

export const standsForANodeOfItsOwn = (node: FomNode): boolean => STANDS_FOR_A_NODE_OF_ITS_OWN.includes(node.kind)

export const drawsWhatThisDesignSourceDidNotExpand = (node: FomNode): boolean =>
  standsForANodeOfItsOwn(node) && node.children.length === NOTHING

const accountingRole = (node: FomNode): AccountedRole => {
  if (isGraphicUnit(node)) return GRAPHIC
  if (statesWords(node)) return 'text'
  return paintsOfItsOwn(node) || drawsWhatThisDesignSourceDidNotExpand(node) ? 'surface' : GROUP
}

type Walked = {readonly rows: readonly AccountedNode[]; readonly units: number}

const ACCOUNTS_FOR_NOTHING: Walked = {rows: [], units: NO_UNITS}

const walked = (input: {
  readonly node: FomNode
  readonly parent: string | null
  readonly inkWasRead: boolean
}): Walked => {
  const {node} = input
  if (input.inkWasRead && node.ink === null) return ACCOUNTS_FOR_NOTHING
  const role = accountingRole(node)
  const named = {key: node.key, parent: input.parent, name: node.name, role}
  if (role === GRAPHIC) return {rows: [{...named, units: ONE_UNIT}], units: ONE_UNIT}
  const below = node.children.map((child) => walked({node: child, parent: node.key, inkWasRead: input.inkWasRead}))
  const units = (role === GROUP ? NO_UNITS : ONE_UNIT) + below.reduce((sum, one) => sum + one.units, NO_UNITS)
  if (units === NO_UNITS) return ACCOUNTS_FOR_NOTHING
  return {rows: [{...named, units}, ...below.flatMap((one) => one.rows)], units}
}

const inkWasRead = (tree: Tree<FomNode>): boolean => !(tree.unread ?? []).some((one) => one.facts.includes(INK))

const regionRoot = (tree: Tree<FomNode>, region: string): FomNode | null => {
  const held = tree.byKey[region]
  if (held !== undefined) return held
  return tree.root.key === region ? tree.root : null
}

export const accountedNodes = (input: {
  readonly tree: Tree<FomNode>
  readonly region: string
}): readonly AccountedNode[] => {
  const root = regionRoot(input.tree, input.region)
  return root === null ? [] : walked({node: root, parent: null, inkWasRead: inkWasRead(input.tree)}).rows
}
