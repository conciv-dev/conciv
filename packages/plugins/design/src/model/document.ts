import {Schema} from 'effect'
import {Hint} from './catalog.js'
import {Box, Facts} from './design.js'

const Opt = Schema.optional

export const DocumentNode = Schema.Struct({
  ...Facts.fields,
  id: Schema.String,
  type: Schema.String,
  name: Schema.String,
  within: Schema.NullOr(Schema.String),
  depth: Schema.Int,
  box: Box,
  absolute: Opt(Schema.Literal(true)),
  implied: Opt(Schema.Literal(true)),
  reflow: Opt(Schema.Struct({kind: Schema.String, minChildWidth: Opt(Schema.Finite)})),
  selector: Opt(Schema.String),
  text: Opt(Schema.String),
  hint: Opt(Hint),
})
export type DocumentNode = typeof DocumentNode.Type

export const DesignDocument = Schema.Struct({
  frame: Schema.String,
  root: Schema.String,
  count: Schema.Int,
  viewport: Schema.Struct({width: Schema.Finite, height: Schema.Finite}),
  rules: Schema.Array(Schema.String),
  warnings: Schema.Array(Schema.String),
  nodes: Schema.Array(DocumentNode),
  components: Opt(Schema.String),
})
export type DesignDocument = typeof DesignDocument.Type
