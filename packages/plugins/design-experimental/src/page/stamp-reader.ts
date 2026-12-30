import type {PageClaim, PageStamp} from './stamps.js'
import {type KeyedElement, readKeyedElements} from './keys.js'

export type PageStamping = {readonly stamps: readonly PageStamp[]; readonly claims: readonly PageClaim[]}

export type StampReader = (input: {readonly root: HTMLElement}) => PageStamping

type Collected = {readonly stamps: PageStamp[]; readonly claims: PageClaim[]}

const collectStamps = (keyed: KeyedElement, into: Collected): void => {
  if (keyed.stamp !== null)
    into.stamps.push({
      node: keyed.key,
      key: keyed.stamp.opening,
      site: keyed.stamp.site,
      list: keyed.stamp.list,
      tag: keyed.element.tagName.toLowerCase(),
      parent: keyed.parent,
    })
  if (keyed.fom !== null) into.claims.push({node: keyed.key, fom: keyed.fom})
  for (const child of keyed.children) collectStamps(child, into)
}

export const readStamps: StampReader = (input) => {
  const found: Collected = {stamps: [], claims: []}
  collectStamps(readKeyedElements(input.root), found)
  return found
}
