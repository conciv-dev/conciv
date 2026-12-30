import type {Tree} from '../model/tree.js'
import type {SeenNode} from '../model/nodes.js'
import {normaliseText} from '../pairing/text.js'
import {seenCodeComponents} from '../store/seen.js'
import type {FomKind, FomNode} from '../model/nodes.js'
import type {Edge, EdgeRelation} from '../model/edge.js'
import {canonicalName, type Component} from '../model/component.js'
import {imageReference, type NameEvidence, nameRefusal} from './name-evidence.js'
import {edgeStanding, seenAt, type StandingEntry, standsAt} from '../model/mapping.js'

const NOTHING = 0

const FIRST_RUN = 1

const NAME_WEIGHT = 0.6

const PROPS_WEIGHT = 0.3

const EXACT_NAME = 1

const SPANNED_NAME = 0.6

const RELATED_AT = 0.3

const MATCHED_AT = 0.6

const CODE_KEY_MARK = '#'

const STANDS_FOR_A_COMPONENT: readonly FomKind[] = ['frame', 'group', 'instance', 'component']

export const codeComponentKey = (component: Component): string =>
  `${component.specifier}${CODE_KEY_MARK}${component.exported ?? component.name}`

const saidWords = (text: string): readonly string[] =>
  normaliseText(text)
    .split(' ')
    .filter((word) => word !== '')

const folded = (text: string): string => saidWords(text).join('')

const spans = (said: readonly string[], wanted: readonly string[]): boolean =>
  said.some((_word, start) => wanted.every((word, offset) => said[start + offset] === word))

const nameScore = (said: readonly string[], name: string): number => {
  const wanted = saidWords(name)
  if (wanted.length === NOTHING) return NOTHING
  if (said.join('') === wanted.join('')) return EXACT_NAME
  return spans(said, wanted) ? SPANNED_NAME : NOTHING
}

const propsFit = (input: {
  readonly variants: Readonly<Record<string, string>>
  readonly component: Component
}): number | null => {
  const stated = Object.entries(input.variants)
  if (stated.length === NOTHING) return null
  const named = new Set(input.component.props.map((prop) => folded(prop.name)))
  const agreed = stated.filter(([key, value]) => named.has(folded(key)) || named.has(folded(value)))
  return agreed.length / stated.length
}

type Scored = {
  readonly component: Component
  readonly name: number
  readonly fit: number | null
  readonly confidence: number
}

const readScore = (input: {
  readonly node: FomNode
  readonly said: readonly string[]
  readonly component: Component
}): Scored => {
  const name = nameScore(input.said, input.component.name)
  const fit = name === NOTHING ? null : propsFit({variants: input.node.variants, component: input.component})
  return {
    component: input.component,
    name,
    fit,
    confidence: name * NAME_WEIGHT + (fit ?? NOTHING) * PROPS_WEIGHT,
  }
}

const readRelation = (scored: Scored, node: FomNode): EdgeRelation => {
  if (scored.name === EXACT_NAME) return 'equivalent'
  if (node.children.length > NOTHING) return 'contains'
  return (scored.fit ?? NOTHING) > NOTHING ? 'equivalent' : 'related'
}

const relatedEdge = (input: {
  readonly key: string
  readonly node: FomNode
  readonly scored: Scored
  readonly margin: number
}): Edge => ({
  kind: 'fom-com',
  left: {model: 'fom', key: input.key},
  right: {model: 'com', key: codeComponentKey(input.scored.component)},
  relation: readRelation(input.scored, input.node),
  reason: {by: 'name', term: input.scored.component.name},
  confidence: input.scored.confidence,
  margin: input.margin,
  moved: null,
})

const readMatches = (input: {
  readonly key: string
  readonly node: FomNode
  readonly components: readonly Component[]
  readonly evidence: NameEvidence
}): readonly Edge[] => {
  const said = saidWords(input.node.name)
  if (said.length === NOTHING) return []
  const scored = input.components.map((component) => readScore({node: input.node, said, component}))
  const kept = scored.filter((one) => {
    if (one.confidence < RELATED_AT) return false
    if (one.name !== EXACT_NAME || (one.fit ?? NOTHING) > NOTHING) return true
    return nameRefusal(input.evidence, one.component.pkg) === null
  })
  if (kept.length === NOTHING) return []
  const rival = Math.max(NOTHING, ...scored.filter((one) => one.confidence < RELATED_AT).map((one) => one.confidence))
  return kept.map((one) =>
    relatedEdge({
      key: input.key,
      node: input.node,
      scored: one,
      margin: Math.max(NOTHING, one.confidence - rival),
    }),
  )
}

export type Correspondence = {
  readonly edges: readonly Edge[]
  readonly standings: readonly StandingEntry[]
  readonly nodes: readonly SeenNode[]
  readonly dropped: readonly string[]
}

export const heldCorrespondence = (input: {
  readonly design: Tree<FomNode>
  readonly components: readonly Component[]
  readonly anchored: ReadonlySet<string>
}): Correspondence => {
  const edges: Edge[] = []
  const standings: StandingEntry[] = []
  const dropped: string[] = []
  const stood = new Set<string>()
  const named = new Set<string>()
  const eligible = Object.entries(input.design.byKey).filter(([, node]) => STANDS_FOR_A_COMPONENT.includes(node.kind))
  const byName = Map.groupBy(eligible, ([, node]) => canonicalName(node.name))
  for (const [key, node] of eligible) {
    const canonical = canonicalName(node.name)
    const evidence = {
      canonical,
      imageRef: imageReference(node),
      occurrences: byName.get(canonical)?.length ?? 1,
      total: eligible.length,
    }
    for (const edge of readMatches({key, node, components: input.components, evidence})) {
      const at = edgeStanding(edge)
      const where = standsAt(at)
      if (stood.has(where)) continue
      if (!input.anchored.has(seenAt(edge.left))) {
        dropped.push(where)
        continue
      }
      stood.add(where)
      named.add(edge.right.key)
      edges.push(edge)
      standings.push({
        at,
        standing: {state: edge.confidence >= MATCHED_AT ? 'matched' : 'tentative', edge, runs: FIRST_RUN},
      })
    }
  }
  return {edges, standings, nodes: seenCodeComponents([...named]), dropped}
}
