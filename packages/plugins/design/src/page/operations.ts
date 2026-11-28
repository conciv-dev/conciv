import {Clock, Effect, Layer, Schema} from 'effect'
import {designErrors} from '../errors/errors.js'
import {
  MIRROR_ATTRIBUTE,
  MeasureInput,
  Measured,
  PicturesInput,
  PicturesOutput,
  RouteOutput,
  ShotsInput,
  ShotsOutput,
  type NodeShot,
} from '../model/live.js'
import type {Tolerances} from '../tolerances.js'
import type {PageCapture} from '@conciv/frontend-plugin-api/page'
import {Capture, captureLayer} from './capture.js'
import {Mirror, mirrorLayer} from './mirror.js'
import {PageMachine} from './page-machine.js'
import {PageReader, pageReaderLayer} from './page-reader.js'

const SNAPSHOT_EXCLUDE = ['style', 'link']

export const pageOperationsLayer = (input: {readonly rules: Tolerances; readonly capture: () => PageCapture}) =>
  Layer.mergeAll(mirrorLayer(input.rules), pageReaderLayer(input.rules), captureLayer(input.capture))

function decoded<A, I>(schema: Schema.Codec<A, I>, value: unknown) {
  return Schema.decodeUnknownEffect(schema)(value).pipe(
    Effect.mapError((cause) =>
      designErrors.PAGE({detail: `the page operation got an unexpected input: ${cause.message}`}),
    ),
  )
}

function encoded<A, I>(schema: Schema.Codec<A, I>, value: A) {
  return Schema.encodeEffect(schema)(value).pipe(
    Effect.mapError((cause) =>
      designErrors.PAGE({detail: `the page operation built an invalid answer: ${cause.message}`}),
    ),
  )
}

export function measureOperation(input: {readonly rules: Tolerances; readonly capture: () => PageCapture}) {
  return (raw: unknown) =>
    Effect.flatMap(Mirror, (locked) =>
      locked.alone(
        Effect.gen(function* () {
          const asked = yield* decoded(MeasureInput, raw)
          const mirror = yield* Mirror
          const reader = yield* PageReader
          const capture = yield* Capture
          const doc = yield* mirror.open(asked)
          const size = {width: asked.width, height: asked.height}
          const measured = yield* mirror.frozen(
            doc,
            Effect.gen(function* () {
              const fontsLoading = yield* mirror.settled(doc)
              const sheets = yield* reader.sheets(doc)
              const plan = PageMachine.cascadePlan(sheets)
              const skip = [`[${MIRROR_ATTRIBUTE}]`, input.capture().exclude].filter((each) => each !== '').join(', ')
              const errors = yield* mirror.errors
              const read = yield* reader.page({doc, plan, size, skip, errors, fontsLoading})
              const now = yield* Clock.currentTimeMillis
              const assembled = PageMachine.assemble({
                page: read.page,
                sheets,
                plan,
                now,
                glyphHalo: input.rules.glyphHalo,
              })
              yield* reader.stamp(read.elements, assembled.stamps)
              const image = yield* capture.page(doc, size, SNAPSHOT_EXCLUDE)
              const hashed = yield* capture.hash(assembled.sheetsText)
              return {...assembled.measured, image, sheets: hashed} satisfies Measured
            }),
          )
          return yield* encoded(Measured, measured)
        }),
      ),
    )
}

export function shotsOperation(raw: unknown) {
  return Effect.flatMap(Mirror, (locked) =>
    locked.alone(
      Effect.gen(function* () {
        const asked = yield* decoded(ShotsInput, raw)
        const mirror = yield* Mirror
        const capture = yield* Capture
        const doc = yield* mirror.open({route: asked.route, width: asked.width, height: asked.height, fresh: false})
        yield* mirror.settled(doc)
        const shots = yield* mirror.frozen(
          doc,
          Effect.forEach(asked.nodes, (node) =>
            capture.node(doc, node).pipe(
              Effect.match({
                onSuccess: (shot): NodeShot => ({shot, error: null}),
                onFailure: (error): NodeShot => ({shot: null, error: error.message}),
              }),
            ),
          ),
        )
        return yield* encoded(ShotsOutput, {shots})
      }),
    ),
  )
}

export function picturesOperation(raw: unknown) {
  return Effect.gen(function* () {
    const asked = yield* decoded(PicturesInput, raw)
    const capture = yield* Capture
    const pictures = yield* Effect.forEach(asked.pictures, (picture) =>
      capture.picture(picture.url, picture.width, picture.height).pipe(
        Effect.match({
          onSuccess: (image) => ({image, error: null}),
          onFailure: (error) => ({image: null, error: error.message}),
        }),
      ),
    )
    return yield* encoded(PicturesOutput, {pictures})
  })
}

export function routeOperation(pathname: () => string) {
  return Effect.flatMap(Effect.sync(pathname), (route) => encoded(RouteOutput, {route}))
}
