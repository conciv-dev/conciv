import {readKeyedElements, type KeyedElement} from './keys.js'
import type {PageStamp} from './stamps.js'

export type StampReader = (input: {readonly root: HTMLElement}) => readonly PageStamp[]

const collectStamps = (keyed: KeyedElement, into: PageStamp[]): void => {
  if (keyed.stamp !== null)
    into.push({
      node: keyed.key,
      key: keyed.stamp.opening,
      site: keyed.stamp.site,
      list: keyed.stamp.list,
      tag: keyed.element.tagName.toLowerCase(),
      parent: keyed.parent,
    })
  for (const child of keyed.children) collectStamps(child, into)
}

export const readStamps: StampReader = (input) => {
  const found: PageStamp[] = []
  collectStamps(readKeyedElements(input.root), found)
  return found
}
