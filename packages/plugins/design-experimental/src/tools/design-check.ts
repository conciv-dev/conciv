import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {deltaMachine} from '../check/delta-machine.js'
import {readAgreements} from '../check/stated-tree.js'
import {designErrors} from '../errors/errors.js'
import {readHints, readRegionKeys} from '../hints/hint-reader.js'
import type {Hint} from '../hints/hint.js'
import type {Delta} from '../model/check.js'
import {keysKnown, type Mapping} from '../model/mapping.js'
import type {FomNode, Measured} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {PageStamp} from '../page/stamps.js'
import type {Tree} from '../model/tree.js'
import {CHECK_DEADLINE, PAGE_WIDTHS} from '../pairing/tolerances.js'
import {fitUnit, readStatedSpacings} from '../resolve/unit-fit.js'
import {DesignSource} from '../services/design-source.js'
import {CheckScorer} from '../services/check-scorer.js'
import {MappingStore} from '../services/mapping-store.js'
import {Measurer} from '../services/measurer.js'
import {Resolver} from '../services/resolver.js'
import {Vocabulary} from '../services/vocabulary.js'
import type {SettleServices} from '../pairing/settle.js'
import {readPageRef, type OpenTabs} from './page.js'
import {CheckInputSchema, CheckOutputSchema, type CheckOutput, type Region} from './schemas.js'
import {readPlaces} from './source-place.js'
import {readScored, readUnpaired} from './standings.js'
import {toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import type {Targets} from './targets.js'

const DESCRIPTION =
  'Check one region of the page against the design it was built from: the stored pairing is read back, the page is measured again, and the answer says what is honoured, what is still unpaired, and whether the region is done. Call design_get first; a region outside a pairing it made comes back unpaired.'

const narrow = (mapping: Mapping, held: ReadonlySet<string>): Mapping => ({
  edges: mapping.edges.filter((edge) => held.has(edge.left.key)),
  standings: mapping.standings.filter((entry) => held.has(entry.at.left.key)),
  at: mapping.at,
  revision: mapping.revision,
  fingerprints: mapping.fingerprints,
})

const NO_DELTAS: readonly Delta[] = []

const NO_HINTS: readonly Hint[] = []

const NO_STAMPS: readonly PageStamp[] = []

const readDeltas = (input: {
  readonly mapping: Mapping
  readonly hints: readonly Hint[]
  readonly design: Tree<FomNode>
  readonly page: Measured | null
  readonly observed: readonly Measured[]
  readonly region: Region
}): readonly Delta[] => {
  if (input.page === null) return NO_DELTAS
  const hash = `${input.page.dom.root.key}:${input.region.key}:${input.mapping.revision}`
  const agreements = readAgreements({design: input.design, page: input.page, mapping: input.mapping})
  return deltaMachine(
    {
      hash,
      agreements,
      hints: input.hints,
      observed: input.observed,
      pairs: input.mapping.edges,
      region: input.region,
    },
    null,
  ).deltas
}

const violatedHints = (deltas: readonly Delta[]): readonly Hint[] =>
  deltas.flatMap((delta) => (delta.honoured === 'violated' ? [delta.hint] : []))

const honouredRefs = (deltas: readonly Delta[]): readonly Ref[] => {
  const held = new Map<string, Ref>()
  for (const delta of deltas) if (delta.honoured === 'honoured') held.set(delta.pair.left.key, delta.pair.left)
  return [...held.values()]
}

export const designCheckTool = (input: {
  readonly services: Context.Context<SettleServices | CheckScorer | Resolver | Vocabulary>
  readonly tabs: OpenTabs
  readonly targets: Targets
}): Tool.Info<typeof CheckInputSchema, typeof CheckOutputSchema> => ({
  name: 'check',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: CheckInputSchema,
  output: CheckOutputSchema,
  execute: (args, context) =>
    Effect.gen(function* () {
      const page = yield* readPageRef({page: args.page, tabId: null, tabs: input.tabs})
      const design = yield* input.targets.recall(page.route)
      if (design === null) return yield* Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: page.route}))
      const source = yield* DesignSource
      const measurer = yield* Measurer
      const store = yield* MappingStore
      const tree = yield* source.read({ref: design})
      const measured = yield* measurer.read({
        session: context.sessionId,
        page,
        widths: PAGE_WIDTHS,
        region: args.region,
        deadline: CHECK_DEADLINE,
      })
      const stored = yield* store.read({route: page.route, design})
      const complete = measured.complete && measured.value.length > 0
      const [first] = measured.value
      const built = first?.dom ?? null
      const stale = stored !== null && built !== null && !keysKnown({mapping: stored, left: tree, right: built})
      const mapping = stored === null || stale ? null : narrow(stored, readRegionKeys(tree, args.region))
      const scorer = yield* CheckScorer
      const resolver = yield* Resolver
      const dialect = yield* (yield* Vocabulary).spoken()
      const hints =
        mapping === null || built === null
          ? NO_HINTS
          : readHints({
              design: tree,
              page: built,
              cssom: first?.cssom ?? null,
              mapping,
              dialect,
              resolver,
              unit: fitUnit(readStatedSpacings(tree)),
              region: args.region,
            })
      const deltas =
        mapping === null
          ? NO_DELTAS
          : readDeltas({
              mapping,
              hints,
              design: tree,
              page: first ?? null,
              observed: measured.value,
              region: args.region,
            })
      const violated = violatedHints(deltas)
      const places = yield* readPlaces({
        hints: violated,
        stamps: first?.stamps ?? NO_STAMPS,
        route: page.route,
        openings: store.openings,
      })
      const output: CheckOutput = {
        region: args.region,
        verdict: mapping === null ? 'not-yet' : scorer.verdict(readScored({mapping, complete, deltas})),
        hints: [...violated],
        places: [...places],
        honoured: [...honouredRefs(deltas)],
        unpaired: mapping === null ? [] : [...readUnpaired(mapping)],
        complete,
        pending: [...measured.pending],
        unserved: [...measured.unserved],
        unread: tree.unread ?? null,
      }
      return {output: CheckOutputSchema.parse(output)}
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure)),
})
