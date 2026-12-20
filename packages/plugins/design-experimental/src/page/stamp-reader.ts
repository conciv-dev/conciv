import {nodeHash} from './node-hash.js'
import {KEY_ATTRIBUTE, SITE_ATTRIBUTE, type PageStamp} from './stamps.js'
import {readChildren} from './walk.js'

export type StampReader = (input: {readonly root: HTMLElement}) => readonly PageStamp[]

export const readStamps: StampReader = (input) => {
  const found: PageStamp[] = []
  const counter = {next: 0}
  const grow = (element: HTMLElement, parent: string | null): void => {
    const hash = nodeHash(counter.next)
    counter.next += 1
    const key = element.getAttribute(KEY_ATTRIBUTE)
    const site = element.getAttribute(SITE_ATTRIBUTE)
    const stamped = key !== null && key !== '' && site !== null && site !== ''
    if (stamped) found.push({hash, key, site, tag: element.tagName.toLowerCase(), parent})
    for (const child of readChildren(element)) grow(child, stamped ? hash : parent)
  }
  grow(input.root, null)
  return found
}
