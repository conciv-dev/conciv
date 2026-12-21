import {Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import {RankingSchema, type ComponentRank, type Ranking} from '../model/component.js'
import {DEFAULT_EXPORT, type ModuleComponents} from './read-module.js'

const NONE = 0

const ONE = 1

const KEY_MARK = '#'

const PATH_MARK = '/'

const EXTENSION_MARK = '.'

const ROUNDING = 1000000

const ROUTE_DIRECTORIES: readonly string[] = ['routes', 'pages']

const ROUTE_FILES: readonly string[] = ['page']

const RankingOptionsSchema = z.looseObject({ranking: RankingSchema.optional()})

type Graph = {
  readonly nodes: readonly string[]
  readonly out: ReadonlyMap<string, ReadonlyMap<string, number>>
  readonly usedBy: ReadonlyMap<string, number>
  readonly entries: ReadonlyMap<string, readonly string[]>
  readonly seeds: readonly string[]
}

const readDetail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const byName = (one: string, other: string): number => one.localeCompare(other)

export const readRanking = (options: unknown): Ranking =>
  RankingSchema.parse(RankingOptionsSchema.parse(options ?? {}).ranking ?? {})

export const rankingOptions = (options: unknown): Effect.Effect<Ranking, DesignError> =>
  Effect.try({
    try: () => readRanking(options),
    catch: (cause) => designErrors.RANKING_REFUSED({detail: readDetail(cause)}),
  })

export const identityName = (each: {readonly name: string; readonly exported: string}): string =>
  each.exported === DEFAULT_EXPORT ? each.name : each.exported

export const identityKey = (input: {readonly name: string; readonly pkg: string | null}): string =>
  `${input.pkg ?? ''}${KEY_MARK}${input.name}`

const baseName = (file: string): string => {
  const last = file.split(PATH_MARK).at(-ONE) ?? file
  return last.split(EXTENSION_MARK)[NONE] ?? last
}

const routeFile = (file: string): boolean => {
  const segments = file.split(PATH_MARK)
  return (
    segments.slice(NONE, -ONE).some((segment) => ROUTE_DIRECTORIES.includes(segment)) ||
    ROUTE_FILES.includes(baseName(file))
  )
}

const declaredKeys = (module: ModuleComponents): readonly string[] =>
  module.declared.map((each) => identityKey({name: identityName(each), pkg: null}))

export const pageComponents = (modules: readonly ModuleComponents[]): ReadonlySet<string> =>
  new Set(modules.filter((module) => routeFile(module.file)).flatMap((module) => [...declaredKeys(module)]))

const renderedCounts = (module: ModuleComponents): ReadonlyMap<string, number> => {
  const held = new Map<string, number>()
  for (const used of module.used) {
    const key = identityKey({name: identityName(used), pkg: used.pkg})
    held.set(key, (held.get(key) ?? NONE) + ONE)
  }
  return held
}

const moduleWeights = (module: ModuleComponents, ranking: Ranking): ReadonlyMap<string, number> => {
  const rendered = renderedCounts(module)
  const held = new Map<string, number>()
  for (const [key, count] of rendered) {
    held.set(key, ranking.renderWeight * (ranking.repeatedRenders === 'each' ? count : ONE))
  }
  for (const imported of module.imported) {
    const key = identityKey({name: identityName(imported), pkg: imported.pkg})
    if (!rendered.has(key)) held.set(key, (held.get(key) ?? NONE) + ranking.importWeight)
  }
  return held
}

const sourcesAndTargets = (input: {
  readonly module: ModuleComponents
  readonly ranking: Ranking
  readonly known: ReadonlySet<string>
}): {readonly declared: readonly string[]; readonly targets: readonly (readonly [string, number])[]} => ({
  declared: declaredKeys(input.module).filter((key) => input.known.has(key)),
  targets: [...moduleWeights(input.module, input.ranking).entries()]
    .filter(([key]) => input.known.has(key))
    .toSorted(([one], [other]) => byName(one, other)),
})

const addEdges = (input: {
  readonly out: Map<string, Map<string, number>>
  readonly callers: Map<string, Set<string>>
  readonly source: string
  readonly targets: readonly (readonly [string, number])[]
}): void => {
  const edges = input.out.get(input.source) ?? new Map<string, number>()
  input.out.set(input.source, edges)
  for (const [target, weight] of input.targets) {
    if (target === input.source) continue
    edges.set(target, (edges.get(target) ?? NONE) + weight)
    const seen = input.callers.get(target) ?? new Set<string>()
    input.callers.set(target, seen)
    seen.add(input.source)
  }
}

const graphFrom = (input: {
  readonly modules: readonly ModuleComponents[]
  readonly ranking: Ranking
  readonly nodes: readonly string[]
}): Graph => {
  const known = new Set(input.nodes)
  const out = new Map<string, Map<string, number>>()
  const callers = new Map<string, Set<string>>()
  const entries = new Map<string, readonly string[]>()
  for (const module of [...input.modules].toSorted((one, other) => byName(one.file, other.file))) {
    const {declared, targets} = sourcesAndTargets({module, ranking: input.ranking, known})
    const reachedFirst = declared.length > NONE ? declared : targets.map(([key]) => key)
    if (routeFile(module.file)) entries.set(module.file, reachedFirst)
    for (const source of declared) addEdges({out, callers, source, targets})
  }
  return {
    nodes: [...input.nodes].toSorted(byName),
    out,
    usedBy: new Map([...callers.entries()].map(([key, seen]) => [key, seen.size])),
    entries,
    seeds: [...new Set([...entries.values()].flat())].toSorted(byName),
  }
}

const reached = (graph: Graph, from: readonly string[]): ReadonlySet<string> => {
  const seen = new Set<string>()
  const pending = [...from]
  while (pending.length > NONE) {
    const node = pending.pop()
    if (node === undefined || seen.has(node)) continue
    seen.add(node)
    for (const target of graph.out.get(node)?.keys() ?? []) pending.push(target)
  }
  return seen
}

const routeReach = (graph: Graph): ReadonlyMap<string, number> => {
  const held = new Map<string, number>()
  for (const from of graph.entries.values()) {
    for (const node of reached(graph, from)) held.set(node, (held.get(node) ?? NONE) + ONE)
  }
  return held
}

const seedVector = (graph: Graph): ReadonlyMap<string, number> => {
  const chosen = graph.seeds.length > NONE ? graph.seeds : graph.nodes
  const share = chosen.length > NONE ? ONE / chosen.length : NONE
  return new Map(chosen.map((key) => [key, share]))
}

const outTotals = (graph: Graph): ReadonlyMap<string, number> =>
  new Map(
    [...graph.out.entries()].map(([node, edges]) => [
      node,
      [...edges.values()].reduce((sum, weight) => sum + weight, NONE),
    ]),
  )

const readScore = (held: ReadonlyMap<string, number>, node: string): number => held.get(node) ?? NONE

const danglingMass = (input: {
  readonly graph: Graph
  readonly totals: ReadonlyMap<string, number>
  readonly scores: ReadonlyMap<string, number>
}): number =>
  input.graph.nodes.reduce(
    (sum, node) => (readScore(input.totals, node) > NONE ? sum : sum + readScore(input.scores, node)),
    NONE,
  )

const steppedScores = (input: {
  readonly graph: Graph
  readonly seed: ReadonlyMap<string, number>
  readonly ranking: Ranking
  readonly totals: ReadonlyMap<string, number>
  readonly scores: ReadonlyMap<string, number>
}): ReadonlyMap<string, number> => {
  const {graph, seed, ranking, totals, scores} = input
  const dangling = danglingMass({graph, totals, scores})
  const next = new Map(
    graph.nodes.map((node) => [
      node,
      (ONE - ranking.damping) * readScore(seed, node) + ranking.damping * dangling * readScore(seed, node),
    ]),
  )
  for (const [node, edges] of graph.out) {
    const total = readScore(totals, node)
    const share = total > NONE ? (ranking.damping * readScore(scores, node)) / total : NONE
    for (const [target, weight] of edges) next.set(target, readScore(next, target) + share * weight)
  }
  return next
}

const deltaBetween = (
  nodes: readonly string[],
  next: ReadonlyMap<string, number>,
  scores: ReadonlyMap<string, number>,
): number => nodes.reduce((sum, node) => sum + Math.abs(readScore(next, node) - readScore(scores, node)), NONE)

const pageRank = (input: {
  readonly graph: Graph
  readonly seed: ReadonlyMap<string, number>
  readonly ranking: Ranking
}): ReadonlyMap<string, number> => {
  const {graph, seed, ranking} = input
  const totals = outTotals(graph)
  let scores: ReadonlyMap<string, number> = new Map(graph.nodes.map((node) => [node, readScore(seed, node)]))
  for (let step = NONE; step < ranking.iterations; step += ONE) {
    const next = steppedScores({graph, seed, ranking, totals, scores})
    const delta = deltaBetween(graph.nodes, next, scores)
    scores = next
    if (delta < ranking.epsilon) break
  }
  return scores
}

export const rankComponents = (input: {
  readonly modules: readonly ModuleComponents[]
  readonly ranking: Ranking
  readonly nodes: readonly string[]
}): ReadonlyMap<string, ComponentRank> => {
  const graph = graphFrom(input)
  const scores = pageRank({graph, seed: seedVector(graph), ranking: input.ranking})
  const routes = routeReach(graph)
  return new Map(
    graph.nodes.map((node) => [
      node,
      {
        score: Math.round(readScore(scores, node) * ROUNDING) / ROUNDING,
        usedBy: graph.usedBy.get(node) ?? NONE,
        routes: routes.get(node) ?? NONE,
      },
    ]),
  )
}
