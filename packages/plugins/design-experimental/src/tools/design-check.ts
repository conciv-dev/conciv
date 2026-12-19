import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {designErrors} from '../errors/errors.js'
import type {Mapping} from '../model/mapping.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import {CHECK_DEADLINE, PAGE_WIDTHS} from '../pairing/tolerances.js'
import {DesignSource} from '../services/design-source.js'
import {CheckScorer} from '../services/check-scorer.js'
import {MappingStore} from '../services/mapping-store.js'
import {Measurer} from '../services/measurer.js'
import type {SettleServices} from '../settle/settle.js'
import {readPageRef, type OpenTabs} from './page.js'
import {CheckInputSchema, CheckOutputSchema, type CheckOutput, type Region} from './schemas.js'
import {readScored, readUnpaired} from './standings.js'
import {toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import type {Targets} from './targets.js'

const DESCRIPTION =
  'Check one region of the page against the design it was built from: the stored pairing is read back, the page is measured again, and the answer says what is honoured, what is still unpaired, and whether the region is done. Call design_get first; a region outside a pairing it made comes back unpaired.'

export const keysOfTree = (tree: Tree<FomNode>): ReadonlyMap<FomNode, string> =>
  new Map(Object.entries(tree.byKey).map(([key, node]): [FomNode, string] => [node, key]))

export const readRegionKeys = (tree: Tree<FomNode>, region: Region): ReadonlySet<string> => {
  const keys = keysOfTree(tree)
  const under = tree.byKey[region.key] ?? tree.root
  const held = new Set<string>()
  const walk = (node: FomNode) => {
    const key = keys.get(node)
    if (key !== undefined) held.add(key)
    for (const child of node.children) walk(child)
  }
  walk(under)
  return held
}

const narrow = (mapping: Mapping, held: ReadonlySet<string>): Mapping => ({
  edges: mapping.edges.filter((edge) => held.has(edge.left.key)),
  standings: mapping.standings.filter((entry) => held.has(entry.node.key)),
  at: mapping.at,
  revision: mapping.revision,
})

export const designCheckTool = (input: {
  readonly services: Context.Context<SettleServices | CheckScorer>
  readonly tabs: OpenTabs
  readonly targets: Targets
}): Tool.Info<typeof CheckInputSchema, typeof CheckOutputSchema> => ({
  name: 'check',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: CheckInputSchema,
  output: CheckOutputSchema,
  execute: (args) =>
    Effect.gen(function* () {
      const page = yield* readPageRef({page: args.page, tabId: null, tabs: input.tabs})
      const design = yield* input.targets.recall(page.route)
      if (design === null) return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: page.route}))
      const source = yield* DesignSource
      const measurer = yield* Measurer
      const store = yield* MappingStore
      const tree = yield* source.read({ref: design})
      const measured = yield* measurer.read({
        page,
        widths: PAGE_WIDTHS,
        region: args.region,
        deadline: CHECK_DEADLINE,
      })
      const stored = yield* store.read({route: page.route, design})
      const complete = measured.complete && measured.value.length > 0
      const mapping = stored === null ? null : narrow(stored, readRegionKeys(tree, args.region))
      const scorer = yield* CheckScorer
      const output: CheckOutput = {
        region: args.region,
        verdict: mapping === null ? 'not-yet' : scorer.verdict(readScored({mapping, complete})),
        hints: [],
        honoured: [],
        unpaired: mapping === null ? [] : [...readUnpaired(mapping)],
        complete,
        pending: [...measured.pending],
      }
      return {output: CheckOutputSchema.parse(output)}
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure)),
})
