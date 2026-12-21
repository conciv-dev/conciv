import type {Edge} from '../../src/model/edge.js'
import {
  edgeStanding,
  readPairedFingerprints,
  reviveMapping,
  seenAt,
  type Mapping,
  type Seen,
} from '../../src/model/mapping.js'
import {readCssom} from '../../src/page/cssom-reader.js'
import {readDom} from '../../src/page/dom-reader.js'
import {readKeyedElements, type KeyedElement} from '../../src/page/keys.js'
import {readStamps} from '../../src/page/stamp-reader.js'
import {readComTree, stampEdges} from '../../src/identity/trees.js'

const CONTEXT = {project: 'p', session: 's', page: 'page', route: '/pricing'}

const FIRST_RUN = 1

const REVISION = 'r1'

export const readSides = (host: HTMLElement) => ({
  left: readComTree({stamps: readStamps({root: host}), openings: [], context: CONTEXT}),
  right: readDom({root: host}),
  styles: readCssom({element: host}),
})

const matched = (edges: readonly Edge[], fingerprints: Mapping['fingerprints']): Mapping =>
  reviveMapping({
    edges,
    standings: edges.map((edge) => ({at: edgeStanding(edge), standing: {state: 'matched', edge, runs: FIRST_RUN}})),
    revision: REVISION,
    fingerprints,
  })

export const recordRun = (host: HTMLElement): Mapping => {
  const edges = stampEdges(readStamps({root: host})).filter((edge) => edge.kind === 'com-dom')
  const mapping = matched(edges, null)
  return matched(edges, readPairedFingerprints({mapping, ...readSides(host)}))
}

export const recordKeys = (keys: readonly string[]): Mapping =>
  matched(
    keys.map((key, at) => ({
      kind: 'fom-dom',
      left: {model: 'fom', key: `${String(at)}:1`},
      right: {model: 'dom', key},
      relation: 'equivalent',
      reason: {by: 'declared'},
      confidence: 1,
      margin: 1,
      pinned: false,
      moved: null,
    })),
    null,
  )

export const recordSeen = (host: HTMLElement): Seen =>
  Object.fromEntries(
    Object.entries(readSides(host).right.byKey).flatMap(([key, node]) =>
      node.fingerprint === null ? [] : [[seenAt({model: 'dom', key}), node.fingerprint]],
    ),
  )

const collectElements = (keyed: KeyedElement, into: Map<string, HTMLElement>): void => {
  into.set(keyed.key, keyed.element)
  for (const child of keyed.children) collectElements(child, into)
}

const elementsByKey = (host: HTMLElement): ReadonlyMap<string, HTMLElement> => {
  const elements = new Map<string, HTMLElement>()
  collectElements(readKeyedElements(host), elements)
  return elements
}

export const readPairedElements = (mapping: Mapping, host: HTMLElement): readonly (HTMLElement | null)[] => {
  const elements = elementsByKey(host)
  return mapping.edges.map((edge) => elements.get(edge.right.key) ?? null)
}

export const readElementKey = (host: HTMLElement, element: HTMLElement): string => {
  const found = [...elementsByKey(host).entries()].find(([, kept]) => kept === element)
  return found?.[0] ?? ''
}
