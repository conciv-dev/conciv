import {readComTree, stampEdges} from '../../src/identity/trees.js'
import {readPairedFingerprints, reviveMapping, type Mapping} from '../../src/model/mapping.js'
import {readDom} from '../../src/page/dom-reader.js'
import {readKeyedElements, type KeyedElement} from '../../src/page/keys.js'
import {readStamps} from '../../src/page/stamp-reader.js'

const CONTEXT = {project: 'p', session: 's', page: 'page', route: '/pricing'}

const FIRST_RUN = 1

export const readSides = (host: HTMLElement) => ({
  left: readComTree({stamps: readStamps({root: host}), openings: [], context: CONTEXT}),
  right: readDom({root: host}),
})

export const recordRun = (host: HTMLElement): Mapping => {
  const edges = stampEdges(readStamps({root: host})).filter((edge) => edge.kind === 'com-dom')
  const mapping = reviveMapping({
    edges,
    standings: edges.map((edge) => ({node: edge.left, standing: {state: 'matched', edge, runs: FIRST_RUN}})),
    revision: FIRST_RUN,
    fingerprints: null,
  })
  return {...mapping, fingerprints: readPairedFingerprints({mapping, ...readSides(host)})}
}

const collectElements = (keyed: KeyedElement, into: Map<string, HTMLElement>): void => {
  into.set(keyed.key, keyed.element)
  for (const child of keyed.children) collectElements(child, into)
}

export const readPairedElements = (mapping: Mapping, host: HTMLElement): readonly (HTMLElement | null)[] => {
  const elements = new Map<string, HTMLElement>()
  collectElements(readKeyedElements(host), elements)
  return mapping.edges.map((edge) => elements.get(edge.right.key) ?? null)
}
