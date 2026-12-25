import type {ContainerContext, Declaration} from '../model/declaration.js'
import {readCssom} from '../page/cssom-reader.js'
import {readKeyedElements, type KeyedElement} from '../page/keys.js'
import type {Box} from './overlay-rpc.js'

export type LiveRects = ReadonlyMap<string, Box>

export type WonDeclaration = {
  readonly property: string
  readonly value: string
  readonly selector: string | null
  readonly sheet: string | null
  readonly important: boolean
}

export type PaintedBy = {
  readonly declarations: number
  readonly sheets: readonly string[]
  readonly won: readonly WonDeclaration[]
  readonly container: string | null
}

const NOTHING = 0

const SHOWN_DECLARATIONS = 5

const readRect = (element: Element): Box => {
  const rect = element.getBoundingClientRect()
  return {x: rect.left, y: rect.top, w: rect.width, h: rect.height}
}

const drawn = (box: Box): boolean => box.w > NOTHING || box.h > NOTHING

export const readLiveRects = (root: HTMLElement): LiveRects => {
  const found = new Map<string, Box>()
  const walk = (node: KeyedElement): void => {
    const box = readRect(node.element)
    if (drawn(box)) found.set(node.key, box)
    for (const child of node.children) walk(child)
  }
  walk(readKeyedElements(root))
  return found
}

const beats = (one: Declaration, other: Declaration): boolean => {
  if ((one.important ?? false) !== (other.important ?? false)) return one.important ?? false
  const [oneId, oneClass, oneType] = one.specificity
  const [otherId, otherClass, otherType] = other.specificity
  if (oneId !== otherId) return oneId > otherId
  if (oneClass !== otherClass) return oneClass > otherClass
  if (oneType !== otherType) return oneType > otherType
  return one.order >= other.order
}

const containerSaid = (container: ContainerContext): string =>
  container.name === null ? container.type : `${container.type} ${container.name}`

const CUSTOM = '--'

const wonDeclarations = (declarations: readonly Declaration[]): readonly WonDeclaration[] => {
  const held = new Map<string, Declaration>()
  for (const declaration of declarations) {
    if (declaration.property.startsWith(CUSTOM)) continue
    const standing = held.get(declaration.property)
    if (standing === undefined || beats(declaration, standing)) held.set(declaration.property, declaration)
  }
  return [...held.values()]
    .toSorted((one, other) => (beats(one, other) ? -1 : 1))
    .slice(NOTHING, SHOWN_DECLARATIONS)
    .map((declaration) => ({
      property: declaration.property,
      value: declaration.value,
      selector: declaration.selector ?? null,
      sheet: declaration.sheet ?? null,
      important: declaration.important ?? false,
    }))
}

export const readPaintedBy = (root: HTMLElement): ReadonlyMap<string, PaintedBy> => {
  const read = readCssom({element: root})
  return new Map(
    Object.entries(read.byKey).map(([key, node]) => [
      key,
      {
        declarations: node.declarations.length,
        sheets: [
          ...new Set(
            node.declarations.flatMap((declaration) => (declaration.sheet === undefined ? [] : [declaration.sheet])),
          ),
        ],
        won: wonDeclarations(node.declarations),
        container: node.container === null ? null : containerSaid(node.container),
      },
    ]),
  )
}
