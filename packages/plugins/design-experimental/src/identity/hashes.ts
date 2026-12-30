import {createHash} from 'node:crypto'
import {digest} from './stamp-machine.js'
import type {Identified, Tree} from '../model/tree.js'

export const imageDigest = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export const readPageHash = (page: Tree<Identified>): string => digest(Object.keys(page.byKey).toSorted())

export const readTreeHash = (tree: Tree<Identified>): string =>
  digest(
    Object.entries(tree.byKey)
      .map(([key, node]) => `${key}:${node.fingerprint ?? ''}`)
      .toSorted(),
  )
