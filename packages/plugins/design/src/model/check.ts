import {Schema} from 'effect'
import {Box} from './design.js'

const Opt = Schema.optional

export const Magnitude = Schema.Literals([
  'much',
  'noticeably',
  'slightly',
  'pin',
  'other',
  'reflow',
  'paint',
  'token-drift',
  'component',
])
export type Magnitude = typeof Magnitude.Type

export const Row = Schema.Struct({
  node: Schema.String,
  id: Schema.String,
  name: Schema.String,
  selector: Schema.NullOr(Schema.String),
  source: Schema.NullOr(Schema.String),
  confidence: Schema.Finite,
  margin: Schema.Finite,
  kind: Schema.String,
  text: Schema.String,
  magnitude: Magnitude,
  width: Opt(Schema.Finite),
  token: Opt(Schema.String),
  component: Opt(Schema.String),
  specifier: Opt(Schema.String),
  kitToken: Opt(Schema.String),
  designToken: Opt(Schema.String),
  property: Opt(Schema.String),
  expected: Opt(Schema.String),
  actual: Opt(Schema.String),
  delta: Opt(Schema.Finite),
})
export type Row = typeof Row.Type

export const Coverage = Schema.Struct({
  nodes: Schema.Int,
  mapped: Schema.Int,
  rendered: Schema.Int,
  missing: Schema.Array(Schema.String),
  gone: Opt(Schema.Array(Schema.String)),
  notRendered: Schema.Array(Schema.String),
  dupes: Schema.Array(Schema.String),
  revoted: Schema.Array(Schema.Struct({id: Schema.String, reason: Schema.String})),
  candidates: Schema.Array(
    Schema.Struct({
      node: Schema.String,
      candidates: Schema.Array(Schema.Struct({selector: Schema.String, score: Schema.Finite})),
    }),
  ),
})
export type Coverage = typeof Coverage.Type

export const Counts = Schema.Struct({
  much: Schema.Int,
  noticeably: Schema.Int,
  slightly: Schema.Int,
  pins: Schema.Int,
  other: Schema.Int,
  rows: Schema.Int,
  reflow: Schema.Int,
  paint: Schema.Int,
  drift: Schema.Int,
})
export type Counts = typeof Counts.Type

export const ReflowTagVerdict = Schema.Struct({
  kind: Schema.String,
  node: Schema.String,
  minChildWidth: Opt(Schema.Finite),
  breakpoint: Opt(Schema.Finite),
  ok: Schema.NullOr(Schema.Boolean),
  why: Schema.NullOr(Schema.String),
})
export type ReflowTagVerdict = typeof ReflowTagVerdict.Type

export const ReflowWidth = Schema.Struct({
  width: Schema.Finite,
  rootHeight: Schema.Finite,
  sticksOut: Schema.Array(Schema.String),
  overflowX: Schema.Boolean,
  overlaps: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
  tags: Schema.Array(ReflowTagVerdict),
})
export type ReflowWidth = typeof ReflowWidth.Type

export const Width = Schema.Struct({width: Schema.Finite, from: Schema.Array(Schema.String)})
export type Width = typeof Width.Type

export const ChangedRegion = Schema.Struct({
  box: Box,
  ids: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      node: Schema.NullOr(Schema.String),
      name: Schema.NullOr(Schema.String),
      source: Schema.NullOr(Schema.String),
      overlap: Schema.Finite,
    }),
  ),
})
export type ChangedRegion = typeof ChangedRegion.Type

export const Progress = Schema.Struct({
  closed: Schema.Int,
  opened: Schema.Int,
  kept: Schema.Array(Schema.Struct({node: Schema.String, id: Schema.String, text: Schema.String, repeat: Schema.Int})),
  mapped: Schema.Struct({gained: Schema.Array(Schema.String), lost: Schema.Array(Schema.String)}),
  pixels: Schema.Struct({now: Schema.NullOr(Schema.Finite), before: Schema.NullOr(Schema.Finite)}),
  changed: Schema.NullOr(
    Schema.Struct({
      ratio: Schema.Finite,
      regions: Schema.Array(ChangedRegion),
      truncated: Schema.Boolean,
      count: Schema.Int,
    }),
  ),
  note: Schema.NullOr(Schema.String),
})
export type Progress = typeof Progress.Type

export const Verdict = Schema.Literals(['done', 'not yet', 'stalled', 'unsettled', 'broken'])
export type Verdict = typeof Verdict.Type

export const Broken = Schema.Struct({
  by: Schema.Literals(['compile', 'runtime']),
  line: Schema.String,
})
export type Broken = typeof Broken.Type

export const Round = Schema.Struct({
  round: Schema.Int,
  frame: Schema.String,
  width: Schema.Finite,
  rows: Schema.Array(Row),
  slight: Schema.Array(Row),
  reflow: Schema.Array(ReflowWidth),
  widths: Schema.Array(Width),
  coverage: Coverage,
  counts: Counts,
  pixels: Schema.NullOr(Schema.Struct({share: Schema.Finite})),
  progress: Schema.NullOr(Progress),
  at: Schema.Finite,
  tree: Schema.String,
  verdict: Verdict,
  reasons: Schema.Array(Schema.String),
  unsettled: Schema.NullOr(Schema.String),
  broken: Schema.NullOr(Broken),
  route: Schema.NullOr(Schema.String),
  fontsWaitedMs: Schema.NullOr(Schema.Finite),
})
export type Round = typeof Round.Type

export const NOTHING_MEASURED: Counts = {
  much: 0,
  noticeably: 0,
  slightly: 0,
  pins: 0,
  other: 0,
  rows: 0,
  reflow: 0,
  paint: 0,
  drift: 0,
}

export const TokenGroup = Schema.Struct({token: Schema.String, text: Schema.String})
export type TokenGroup = typeof TokenGroup.Type

export const ReplyFrame = Schema.Struct({
  width: Schema.Finite,
  round: Schema.NullOr(Schema.Int),
  verdict: Verdict,
  unchanged: Opt(Schema.Literal(true)),
  unsettled: Opt(Schema.Literal(true)),
  rows: Schema.Array(Schema.Union([Row, TokenGroup])),
  coverage: Schema.NullOr(Coverage),
  counts: Schema.NullOr(Counts),
  pixels: Schema.NullOr(Schema.Struct({share: Schema.Finite})),
  progress: Opt(Schema.NullOr(Progress)),
})
export type ReplyFrame = typeof ReplyFrame.Type

export const CheckReply = Schema.Struct({
  verdict: Verdict,
  reasons: Schema.Array(Schema.String),
  frames: Schema.Array(ReplyFrame),
})
export type CheckReply = typeof CheckReply.Type
