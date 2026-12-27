import {edgeModels, type Edge, type EdgeKind} from '../model/edge.js'
import {edgeStanding, reviveMapping, type Mapping, type StandingEntry} from '../model/mapping.js'
import type {Tolerances} from '../model/nodes.js'
import type {Model} from '../model/ref.js'
import {readChildren} from './placement.js'
import type {Lineage} from './settled.js'
import type {Sided} from './sides.js'

const NO_WRAPPER = 0

const NO_CHARGE = 0

const ONE_LEVEL = 1

const ONE_CHILD = 1

const SETTLED = 1

const NOTHING = 0

const CERTAIN = 1

const ONE_RUN = 1

const SAME_MODEL_KIND: Readonly<Partial<Record<Model, EdgeKind>>> = {fom: 'fom-fom', dom: 'dom-dom'}

export type Nesting = {
  readonly parents: ReadonlyMap<string, string>
  readonly children: ReadonlyMap<string, number>
  readonly wraps: ReadonlySet<string>
}

type Wrapped = {readonly keys: readonly string[]; readonly covers: number}

export const carriesNothingOfItsOwn = (one: Sided): boolean =>
  one.placement.family === 'container' && one.placement.text === '' && !one.placement.marked

export const readNesting = (input: {readonly side: readonly Sided[]; readonly lineage: Lineage}): Nesting => ({
  parents: input.lineage.parents,
  children: new Map(input.side.map((one) => [one.ref.key, readChildren(one.node).length])),
  wraps: new Set(input.side.filter(carriesNothingOfItsOwn).map((one) => one.ref.key)),
})

export const readWrapped = (input: {
  readonly nesting: Nesting
  readonly from: string
  readonly upTo: string
  readonly claimed: ReadonlySet<string>
}): Wrapped | null => {
  const keys: string[] = []
  let walk = input.nesting.parents.get(input.from)
  while (walk !== undefined && walk !== input.upTo) {
    if (!input.nesting.wraps.has(walk) || input.claimed.has(walk) || keys.includes(walk)) return null
    keys.push(walk)
    walk = input.nesting.parents.get(walk)
  }
  if (walk === undefined) return null
  const [nearest] = keys
  const covers = nearest === undefined ? ONE_CHILD : (input.nesting.children.get(nearest) ?? ONE_CHILD)
  return {keys, covers: Math.max(ONE_CHILD, covers)}
}

export const explainedAt = (wrapper: string, over: string): string => `${wrapper}|${over}`

const wrapperCharge = (input: {
  readonly wrapped: Wrapped
  readonly over: string
  readonly explained: ReadonlySet<string>
  readonly rules: Tolerances
}): number => {
  const charged = input.wrapped.keys.filter((key) => !input.explained.has(explainedAt(key, input.over))).length
  if (charged === NO_WRAPPER) return NO_CHARGE
  const {openCost, extendCost} = input.rules.wrapper
  return (openCost + extendCost * (charged - ONE_LEVEL)) / input.wrapped.covers
}

export const parentCredit = (input: {
  readonly nesting: Nesting
  readonly from: string
  readonly upTo: string
  readonly claimed: ReadonlySet<string>
  readonly explained: ReadonlySet<string>
  readonly rules: Tolerances
}): number => {
  const wrapped = readWrapped({nesting: input.nesting, from: input.from, upTo: input.upTo, claimed: input.claimed})
  if (wrapped === null) return NOTHING
  return Math.max(
    NOTHING,
    SETTLED - wrapperCharge({wrapped, over: input.upTo, explained: input.explained, rules: input.rules}),
  )
}

export const sameModelKind = (model: Model): EdgeKind | null => SAME_MODEL_KIND[model] ?? null

export const wrapperKind = (kind: EdgeKind): EdgeKind | null => sameModelKind(edgeModels(kind)[1])

export const readExplained = (edges: readonly Edge[]): ReadonlySet<string> =>
  new Set(edges.map((edge) => explainedAt(edge.left.key, edge.right.key)))

export const explainedWrappers = (input: {
  readonly kind: EdgeKind
  readonly edges: readonly Edge[]
  readonly above: ReadonlyMap<string, string>
  readonly nesting: Nesting
}): readonly Edge[] => {
  const kind = wrapperKind(input.kind)
  if (kind === null) return []
  const [model] = edgeModels(kind)
  const over = new Map(input.edges.map((edge) => [edge.left.key, edge.right.key]))
  const claimed = new Set(over.values())
  const minted = new Map<string, Edge>()
  for (const edge of input.edges) {
    const parent = input.above.get(edge.left.key)
    const upTo = parent === undefined ? undefined : over.get(parent)
    if (upTo === undefined) continue
    const wrapped = readWrapped({nesting: input.nesting, from: edge.right.key, upTo, claimed})
    if (wrapped === null) continue
    for (const key of wrapped.keys)
      minted.set(explainedAt(key, upTo), {
        kind,
        left: {model, key},
        right: {model, key: upTo},
        relation: 'part-of',
        reason: {by: 'declared'},
        confidence: CERTAIN,
        margin: CERTAIN,
        pinned: false,
        moved: null,
      })
  }
  return [...minted.values()]
}

export const keepExplained = (input: {
  readonly mapping: Mapping
  readonly wrappers: readonly Edge[]
  readonly explained: Mapping | null
}): Mapping => {
  if (input.wrappers.length === NO_WRAPPER) return input.mapping
  const standings = input.wrappers.map((edge): StandingEntry => {
    const was = input.explained?.at(edgeStanding(edge)) ?? null
    const stood = was !== null && (was.state === 'matched' || was.state === 'tentative') ? was.runs : NOTHING
    return {at: edgeStanding(edge), standing: {state: 'matched', edge, runs: stood + ONE_RUN}}
  })
  return reviveMapping({
    edges: [...input.mapping.edges, ...input.wrappers],
    standings: [...input.mapping.standings, ...standings],
    revision: input.mapping.revision,
    fingerprints: input.mapping.fingerprints,
  })
}
