import {Effect, Schema} from 'effect'
import {designErrors} from './errors/errors.js'

const CatalogOptions = Schema.Struct({
  sources: Schema.Array(Schema.Literal('vite-oxc'))
    .pipe(Schema.withDecodingDefault(Effect.succeed(['vite-oxc' as const])))
    .annotate({description: 'the component sources to scan; none turns the scan, the section and the hints off'}),
  hint: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))).annotate({
    description: 'design_get names the component a node probably is',
  }),
  section: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))).annotate({
    description: 'design_get carries the component list',
  }),
  appTierFull: Schema.Int.pipe(Schema.withDecodingDefault(Effect.succeed(24))).annotate({
    description: 'the most app components the list shows in full before it counts the rest',
  }),
  hintConfidence: Schema.Finite.pipe(Schema.withDecodingDefault(Effect.succeed(0.5))).annotate({
    description: 'the lowest score a hint is given at',
  }),
  tokens: Schema.Array(Schema.Literal('css'))
    .pipe(Schema.withDecodingDefault(Effect.succeed(['css' as const])))
    .annotate({description: 'the token sources to read; none turns token drift off and keeps every paint row'}),
  tokenFiles: Schema.Array(Schema.String)
    .pipe(Schema.withDecodingDefault(Effect.succeed([])))
    .annotate({
      description:
        'the stylesheets to read tokens from, relative to the project root; none reads the kit exported ones',
    }),
})

export const Options = Schema.Struct({
  show: Schema.Array(Schema.Literal('progress'))
    .pipe(Schema.withDecodingDefault(Effect.succeed([])))
    .annotate({
      description: 'reply fields sent to the agent beyond the default; progress is computed and stored either way',
    }),
  catalog: CatalogOptions.pipe(Schema.withDecodingDefault(Effect.succeed({}))),
})
export type Options = typeof Options.Type

export function readOptions(input: unknown) {
  return Schema.decodeUnknownEffect(Options)(input ?? {}).pipe(
    Effect.mapError((cause) => designErrors.INVALID_OPTIONS({detail: cause.message, cause})),
  )
}
