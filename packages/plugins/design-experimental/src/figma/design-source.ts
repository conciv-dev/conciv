import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {Effect, Layer} from 'effect'
import {FetchHttpClient} from 'effect/http'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import {DesignSource} from '../services/design-source.js'
import type {DesignRef} from '../tools/schemas.js'
import {FigmaApi, figmaApiLayer, readNodesDocument, refName} from './figma-api.js'
import {declareFigmaKey, FigmaKey, findFigmaKey} from './figma-key.js'
import type {FigmaNodesDocument} from './figma-schema.js'
import {pickFrame, readFomTree} from './fom-reader.js'
import {keepCachedDesign, readCachedDesign} from '../store/design-cache.js'
import {StoreDb, type StoreDatabase} from '../store/mapping-store.js'

const PASTED = 'the pasted design'

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

const grow = (
  document: FigmaNodesDocument,
  ref: DesignRef,
  file: string,
): Effect.Effect<Tree<FomNode>, DesignError> => {
  const frame = pickFrame(document, ref.node)
  if (frame === null) return Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: refName(ref)}))
  return Effect.try({
    try: () => readFomTree(frame),
    catch: (cause) => designErrors.UNPARSED({file, detail: readDetail(cause)}),
  })
}

const pastedRef: DesignRef = {file: PASTED, node: ''}

const readFresh = (input: {readonly api: FigmaApi; readonly db: StoreDatabase; readonly ref: DesignRef}) =>
  Effect.gen(function* () {
    const {api, db, ref} = input
    const version = yield* api.version(ref).pipe(Effect.orElseSucceed(() => null))
    const held = yield* readCachedDesign(db, ref)
    if (held !== null && version !== null && held.version === version) return held.document
    const document = yield* api.nodes(ref)
    yield* keepCachedDesign({db, ref, document, version})
    return document
  })

const figmaDesignSource = (api: FigmaApi, db: StoreDatabase): DesignSource => ({
  read: (input) =>
    'pasted' in input
      ? Effect.flatMap(readNodesDocument(input.pasted, pastedRef), (document) => grow(document, pastedRef, PASTED))
      : Effect.flatMap(readFresh({api, db, ref: input.ref}), (document) =>
          grow(document, input.ref, refName(input.ref)),
        ),
})

export const figmaDesignSourceLayer = (
  ctx: Pick<PluginContext, 'integration'>,
): Layer.Layer<DesignSource, never, StoreDatabase> =>
  Layer.effect(DesignSource)(
    Effect.gen(function* () {
      yield* Effect.orDie(declareFigmaKey(ctx))
      const api = yield* FigmaApi
      const db = yield* StoreDb
      return figmaDesignSource(api, db)
    }),
  ).pipe(
    Layer.provide(
      figmaApiLayer.pipe(
        Layer.provide(Layer.merge(Layer.succeed(FigmaKey)({read: findFigmaKey(ctx)}), FetchHttpClient.layer)),
      ),
    ),
  )
