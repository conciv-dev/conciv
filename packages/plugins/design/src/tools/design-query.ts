import {Effect, Schema} from 'effect'
import type * as Tool from '@conciv/protocol/schema/tool'
import type {CelShape} from '../store/cel.js'
import type {CheckStoreShape} from '../store/check-store.js'
import {LogMachine} from '../store/log-machine.js'
import {QueryMachine} from '../store/query-machine.js'
import {toToolError} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'

const Expression = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2000))

const QueryInput = Schema.Struct({
  from: Schema.Literals(LogMachine.SOURCES).annotate({description: 'the source to read'}),
  where: Schema.optional(Expression).annotate({
    description: 'a CEL predicate over the source fields, e.g. round == 3 && magnitude in ["much", "noticeably"]',
  }),
  select: Schema.optional(Expression).annotate({
    description: 'a CEL expression per row, e.g. {"node": node, "fill": fill}; every field when absent',
  }),
  order: Schema.optional(
    Schema.Array(Schema.Struct({field: Schema.String, dir: Schema.Literals(['asc', 'desc'])})).check(
      Schema.isMaxLength(8),
    ),
  ).annotate({description: 'the fields to sort by, in turn (seq is the order rows were written)'}),
  limit: Schema.optional(Schema.Int.check(Schema.isBetween({minimum: 1, maximum: 1000}))).annotate({
    description: 'the most rows to return',
  }),
  cursor: Schema.optional(Schema.String).annotate({description: 'the next of an earlier page with the same order'}),
})

const QueryOutput = Schema.Struct({
  results: Schema.Array(Schema.Unknown),
  total: Schema.Int,
  next: Schema.NullOr(Schema.String),
})

const SOURCES_TEXT =
  "Every row carries seq, session, frames (the frame set), frame, width, round and at. rounds (one per design_check: verdict, route, much, noticeably, slightly, pins, other, reflow, paint, drift, rows_count, nodes, mapped, rendered, revoted, pixel_share, pixel_before, closed, opened, kept, gained, lost, changed_ratio, changed_regions, note, unsettled, broken, broken_by, reasons, fonts_waited_ms, tree, image_mismatch: per design node with an image, the share of its picture that did not match), rows (what a round found, slight rows included: node, id, name, selector, source, confidence, margin, kind, text, magnitude, at_width, token, component, specifier, kit_token, design_token, property, expected, actual, delta), missing (kind missing, not_rendered, dupe or gone, node), candidates (tied votes: node, selector, score), widths (measured, from, root_height, overflow_x), regions (where the screenshot changed since the round before: x, y, w, h, id, node, name, source, overlap, truncated), fom (the mapping per conciv id and design node: id, node, instance, confidence, margin, mapped_round, joined to that node's look), nodes (one per design node, written with the first round of a frame: node, name, type, kind, within, depth, x, y, w, h, text, fill, fill_kind, stroke, stroke_weight, radius, font_family, font_weight, font_size, line_height, component, implied), hints (round 0, written by design_get: node, hint, specifier, confidence), node_components (which project component rendered each design node in a round: node, component_id, component, specifier, source)."

export function designQueryTool(input: {readonly store: CheckStoreShape; readonly cel: CelShape}) {
  const {store, cel} = input
  const query: Tool.Info<typeof QueryInput, typeof QueryOutput> = {
    name: 'query',
    options: DESIGN_TOOL_OPTIONS,
    description: `Read the design check log and return {results, total, next}: from names the source; rows of this session only unless where names session; where is a CEL predicate (a row it fails on does not match), select a CEL expression per row (a row it fails on gives null), order the fields to sort by, limit the most rows, cursor the next page. ${SOURCES_TEXT}`,
    input: QueryInput,
    output: QueryOutput,
    execute: (args, context) =>
      Effect.gen(function* () {
        const where = args.where === undefined ? null : yield* cel.compile('where', args.where)
        const select = args.select === undefined ? null : yield* cel.compile('select', args.select)
        const session = QueryMachine.namesSession(where?.run.ast ?? null) ? null : context.sessionId
        const stored = yield* store.read(args.from, session)
        const rows = stored.map(QueryMachine.rowFields)
        const kept = yield* Effect.filter(rows, (row) =>
          where === null
            ? Effect.succeed(true)
            : cel.evaluate(where, QueryMachine.celContext(row)).pipe(
                Effect.map((value) => value === true),
                Effect.orElseSucceed(() => false),
              ),
        )
        const results = yield* Effect.forEach(QueryMachine.ordered(kept, args.order), (row) =>
          select === null
            ? Effect.succeed(row)
            : cel.evaluate(select, QueryMachine.celContext(row)).pipe(
                Effect.map(QueryMachine.plain),
                Effect.orElseSucceed(() => null),
              ),
        )
        return {output: QueryMachine.paged(results, args.limit, args.cursor)}
      }).pipe(Effect.mapError(toToolError)),
  }
  return query
}
