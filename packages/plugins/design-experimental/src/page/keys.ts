import {type PageElement, readChildren} from './walk.js'
import {FOM_ATTRIBUTE, KEY_ATTRIBUTE, LIST_ATTRIBUTE, SITE_ATTRIBUTE} from './stamps.js'

export type ElementStamp = {readonly opening: string; readonly site: string; readonly list: string | null}

export type KeyedElement = {
  readonly element: PageElement
  readonly key: string
  readonly stamp: ElementStamp | null
  readonly fom: string | null
  readonly parent: string | null
  readonly children: readonly KeyedElement[]
}

const NONE = 0

const ONCE = 1

const STEP = '/'

const REPEAT = '#'

const WITHIN = '@'

const readAttribute = (element: PageElement, name: string): string | null => {
  const value = element.getAttribute(name)
  return value === null || value === '' ? null : value
}

const readStamp = (element: PageElement): ElementStamp | null => {
  const opening = readAttribute(element, KEY_ATTRIBUTE)
  const site = readAttribute(element, SITE_ATTRIBUTE)
  return opening === null || site === null ? null : {opening, site, list: readAttribute(element, LIST_ATTRIBUTE)}
}

const listedOpening = (stamp: ElementStamp): string =>
  stamp.list === null ? stamp.opening : `${stamp.opening}${WITHIN}${stamp.list}`

const under = (parent: string | null, segment: string): string => `${parent ?? ''}${STEP}${segment}`

const placedOpening = (stamp: ElementStamp, parent: string | null, seen: Map<string, number>): string => {
  const listed = under(parent, listedOpening(stamp))
  const before = seen.get(listed) ?? NONE
  seen.set(listed, before + ONCE)
  return before === NONE ? listed : `${listed}${REPEAT}${String(before)}`
}

const pathUnder = (parent: string | null, path: readonly number[]): string => under(parent, path.join(STEP))

export const readKeyedElements = (root: PageElement): KeyedElement => {
  const seen = new Map<string, number>()
  const grow = (element: PageElement, parent: string | null, path: readonly number[]): KeyedElement => {
    const stamp = readStamp(element)
    const key = stamp === null ? pathUnder(parent, path) : placedOpening(stamp, parent, seen)
    const children = readChildren(element).map((child, index) =>
      grow(child, stamp === null ? parent : key, stamp === null ? [...path, index] : [index]),
    )
    return {element, key, stamp, fom: readAttribute(element, FOM_ATTRIBUTE), parent, children}
  }
  return grow(root, null, [])
}
