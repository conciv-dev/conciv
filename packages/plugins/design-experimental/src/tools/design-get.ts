import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {findingsAtIntervals, sayUnevaluable, unionOfIntervals} from '../check/at-intervals.js'
import {designErrors} from '../errors/errors.js'
import type {Edge} from '../model/edge.js'
import type {CssomNode, FomNode} from '../model/nodes.js'
import {NOTHING_UNREAD, type Tree} from '../model/tree.js'
import {GET_DEADLINE, PAGE_WIDTHS} from '../pairing/tolerances.js'
import {CheckScorer} from '../services/check-scorer.js'
import {MappingStore} from '../services/mapping-store.js'
import {Resolver} from '../services/resolver.js'
import {Vocabulary} from '../services/vocabulary.js'
import {settleTarget, type SettledFrame, type SettleServices} from '../pairing/settle.js'
import {fomsBySite} from '../identity/fom-sites.js'
import {readDeclared} from './declared.js'
import {readDesignRefs} from './design-link.js'
import {sayUnexpressible, unionOfUnexpressible} from './expressible.js'
import {readAccounted} from './inventory.js'
import {readPageRef, type OpenTabs} from './page.js'
import {
  GET_TOOL,
  GetInputSchema,
  GetOutputSchema,
  RegionSchema,
  type DesignRef,
  type GetOutput,
  type IntervalFindings,
  type Region,
} from './schemas.js'
import {readPlaces} from './source-place.js'
import {readScored, readUnpaired} from './standings.js'
import {parsedAnswer, toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import type {Targets} from './targets.js'

const NO_EDGES: readonly Edge[] = []

const NOTHING_COMPARED = 0

const readCssomOfPage = (frames: readonly SettledFrame[]): readonly CssomNode[] =>
  frames.flatMap((frame) => frame.readings.flatMap((reading) => Object.values(reading.cssom.byKey)))

const regionOfFrame = (input: {
  readonly asked: Region | null
  readonly frame: {readonly design: DesignRef; readonly tree: Tree<FomNode>}
}): Region =>
  input.asked !== null && input.asked.key in input.frame.tree.byKey
    ? input.asked
    : RegionSchema.parse({model: 'fom', key: input.frame.design.node})

const DESCRIPTION =
  'Read a Figma region as hints: the design and the page are paired once, the pairing is stored, and a later call on an unchanged page reads it back instead of matching again. Pass the Figma URL as design, the page to pair it with, and a region to narrow it to one frame. served.readerFormat names the document reader revision and readerStatus compares it with the current reader. A cached read that supplied missing facts is named in supplement. served.designSource says which design source answered the design, whether it came from a fresh read or the one the store held, and how old that one is in milliseconds; pass reread to drop the design the store held and read it again, which is what to do when served reports an age the design may have moved on in. unread says what the design source that answered could not read, one entry per reason and each naming the facts it covers, so a reader can tell a design that states nothing from a design source that states nothing about it: how is bounded when the call was cut short by the deadline it states, refused when the design source said no, unreadable when it answered with no content at all, unshaped when it answered in a shape this design source does not read that fact from, naming that shape in shape, unparsed when it answered code the parser refused, naming the first thing it refused in detail, unasked when this design source did not make the call because the design names a node that call cannot be asked about, which is the document root a Figma link that names no node resolves to, unspoken when the call answered and carried that fact for some nodes of the design and not for others, naming those others in nodes, and uncarried when the call answered in full and its answer does not carry that fact at all, which is how the Figma desktop server reports the clip, stroke, effect, opacity, reflow, growth and constraint facts the REST API reads. An empty list means the design source that answered carried every fact it is asked for, so silence and agreement are different answers here. accounted is what the page owes, read off the design alone and informative before a page exists: one row per design node that is an accounting unit or holds one, naming the FOM node key to pass back as region, the parent, the layer name, the role — text, graphic for an image or a drawing counted as one however many paths it holds, surface for a node that paints of its own, group for one that paints nothing and only holds — units, the accounting units at or under that node including itself, so the region root carries the total, state, what is owed there, and identity, what the matcher established, kept apart so a picture that discharges an obligation never erases the record of a failed match. state is on-page where a stored pairing names the node, covered where an ancestor’s page crop and design crop are the same bytes, which discharges every unit beneath it that is not itself on-page and reports them as one number in covers on that ancestor’s row rather than as rows of their own, unmatched where the matcher found no counterpart, which says that and not that the thing is missing from the page, and unchecked where nothing was established at all, which claims nothing whatever: an inventory full of unchecked is a statement about this tool and never evidence that a page is empty. at names the widths the state was established at and is empty for unchecked, and covers names how many units the picture discharged, the width run that discharge governs and the width the picture was taken at, so a card that matches at one width claims nothing at another. A covered unit still counts in units, so deleting work never improves a number here. measured names the widths a measurement came back at, and it is the positive of unserved, which names each width no measurement came back for, the widths left ungoverned among them; between the two a reader sees what the page was read at without being told what to conclude from it. unanswered names each design frame whose pairing did not answer, with the band it governs and the reason: the page measured nothing in that band, the pairing ran past the time this call had, the page was read at fewer widths than the call asked for, a design source answered for part of the nodes, or the pairing answered for part of the design nodes it was given. None of these says how much the design source carried: a region whose text, fills and autoLayout were never read is measured and answered all the same, with those facts named in unread. declared is what the page itself says about which design node an element was built from, and whether the evidence agrees. The plugin writes that claim: once a pairing settles a design node onto an element whose source place is unambiguous, confident at or above the floor a check verdict rests on, and matched rather than tentative, the next stamp pass writes data-conciv-fom onto that element’s own JSX opening beside data-conciv-site, so the id is earned from a pairing that was made rather than asserted by hand and is rewritten after a refactor instead of rotting. A claim is never a thumb on the scale: it is fed back into the next pairing as a seed of no weight, which guarantees the pair is kept as a candidate and scored on its merits however far the element has moved, and nothing more, so the solve is free to disagree. Each entry says which of four it is. corroborated names the design node and the page node the pairing joined them at, with the confidence and margin of that pair, because a declaration that held is worth saying and not only a silence. contradicted names the same two and does not substitute what the solve preferred for what the page claimed: paired is the design node the solve put on that element, elsewhere the page node it put that design node on, and either is null where the solve named none, which is the pair being refused rather than reassigned. absent is a claim naming a key the design the call read holds no node under, which is an id that named nothing or no longer does. unrendered is a design node a settled pairing named at a source place whose element carries no stamp on this page, so what was written there was swallowed before it reached the DOM, which is this plugin’s own bug and is reported rather than resolved by falling back to matching. An empty list means the page carried no claim and no settled pairing had written one, which is what every page answered before this existed. It names no version: the design a key names can have moved on since the pairing that earned it, and nothing here detects that.'

export const designGetTool = (input: {
  readonly services: Context.Context<SettleServices | CheckScorer | Resolver | Vocabulary>
  readonly tabs: OpenTabs
  readonly targets: Targets
}): Tool.Info<typeof GetInputSchema, typeof GetOutputSchema> => ({
  name: 'get',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: GetInputSchema,
  output: GetOutputSchema,
  execute: (args, context) =>
    Effect.gen(function* () {
      const declared = yield* (yield* Vocabulary).boundaries()
      const links = readDesignRefs(args.design)
      const [unlinked] = links.unlinked
      if (unlinked !== undefined) return yield* Effect.fail(designErrors.LINK_UNREAD({design: unlinked}))
      const designs = links.refs
      const [primary] = designs
      if (primary === undefined) return yield* Effect.fail(designErrors.NAMED_NO_FRAME())
      const page = yield* readPageRef({page: args.page, tabId: context.browserTabId, tabs: input.tabs})
      const settled = yield* settleTarget({
        session: context.sessionId,
        designs,
        document: args.document,
        page,
        region: args.region,
        widths: PAGE_WIDTHS,
        boundaries: declared.viewport.map((boundary) => boundary.px),
        deadline: GET_DEADLINE,
        reread: args.reread === true,
      })
      yield* input.targets.remember({route: page.route, designs})
      const store = yield* MappingStore
      const scorer = yield* CheckScorer
      const resolver = yield* Resolver
      const dialect = yield* (yield* Vocabulary).spokenAt({nodes: readCssomOfPage(settled.frames)})
      const framed = yield* Effect.sync(() =>
        settled.frames.map((frame) => {
          const region = regionOfFrame({asked: args.region, frame})
          return {region, ...findingsAtIntervals({frame, dialect, resolver, region})}
        }),
      ).pipe(Effect.withSpan('design.hints'))
      const intervals: readonly IntervalFindings[] = framed.flatMap((frame) => frame.intervals)
      yield* sayUnevaluable(intervals)
      const unexpressible = unionOfUnexpressible(intervals)
      yield* sayUnexpressible(unexpressible)
      const hints = unionOfIntervals(intervals)
      const related = yield* store.read({route: page.route, design: primary})
      const places = yield* readPlaces({
        hints,
        stamps: settled.stamps,
        route: page.route,
        correspondence: related?.edges ?? NO_EDGES,
        openings: store.openings,
      })
      const accounted = yield* Effect.forEach(settled.frames, (frame, at) =>
        readAccounted({
          store,
          route: page.route,
          design: frame.design,
          region: framed[at]?.region ?? regionOfFrame({asked: args.region, frame}),
          tree: frame.tree,
          mapping: frame.value,
          readings: frame.readings,
        }),
      )
      const claimed = readDeclared({
        claims: settled.claims,
        design: settled.design,
        mapping: settled.value,
        planned: fomsBySite([related]),
        stamps: settled.stamps,
      })
      const output: GetOutput = {
        design: primary,
        regions: settled.frames.map((frame, at) => ({
          region: framed[at]?.region ?? regionOfFrame({asked: args.region, frame}),
          verdict: scorer.verdict(
            readScored({
              mapping: frame.value,
              complete: frame.complete,
              readings: framed[at]?.compared ?? NOTHING_COMPARED,
              deltas: [],
            }),
          ),
        })),
        hints: [...hints],
        unexpressible: [...unexpressible],
        intervals: [...intervals],
        places: [...places],
        accounted: accounted.flat(),
        declared: [...claimed],
        unpaired: [...readUnpaired(settled.value)],
        measured: settled.readings.map((reading) => Math.round(reading.width)),
        unanswered: [...settled.unanswered],
        pending: [...settled.pending],
        unserved: [...settled.unserved],
        unreached: [...settled.unreached],
        unread: [...(settled.design?.unread ?? NOTHING_UNREAD)],
        served: settled.design?.served ?? null,
      }
      return {
        output: yield* parsedAnswer({
          schema: GetOutputSchema,
          answer: output,
          tool: GET_TOOL,
          wrote: settled.value.revision,
        }),
      }
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.get')),
})
