import {Context, Effect, FileSystem, Layer, Path, Schema} from 'effect'
import type {EvlogError} from 'evlog'
import {designErrors} from '../errors/errors.js'
import {FigmaApi} from '../figma/figma-api.js'
import {FigmaNodesDocument} from '../figma/figma-schema.js'
import {
  frameKey,
  pngSignature,
  readImageRef,
  routeReader,
  type FigmaLink,
  type FrameInput,
} from '../figma/link-machine.js'

export type FrameRead = {
  readonly key: string
  readonly ref: string
  readonly link: FigmaLink | null
  readonly document: FigmaNodesDocument
  readonly image: Effect.Effect<Uint8Array, EvlogError>
}

export interface FrameReaderShape {
  readonly read: (input: FrameInput, scale: number) => Effect.Effect<FrameRead, EvlogError>
}

export const FrameReader = Context.Service<FrameReaderShape>('@conciv/plugin-design/FrameReader')

export const frameReaderLayer = (project: string) =>
  Layer.effect(FrameReader)(
    Effect.gen(function* () {
      const api = yield* FigmaApi
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path

      const located = (file: string) => (path.isAbsolute(file) ? file : path.join(project, file))

      const readFile = (file: string) =>
        fs.readFile(located(file)).pipe(
          Effect.catchReason('PlatformError', 'NotFound', () => Effect.fail(designErrors.FIGMA_NO_DOCUMENT({file}))),
          Effect.catchTag('PlatformError', (cause) =>
            Effect.fail(designErrors.UNREADABLE({file, detail: cause.message, cause})),
          ),
        )

      const decodeDocument = (body: unknown) =>
        Schema.decodeUnknownEffect(FigmaNodesDocument)(body).pipe(
          Effect.mapError((cause) => designErrors.FIGMA_DOCUMENT({detail: cause.message, cause})),
        )

      const parseJson = (text: string) =>
        Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))(text).pipe(
          Effect.mapError((cause) => designErrors.FIGMA_DOCUMENT({detail: cause.message, cause})),
        )

      const readDocument = (document: unknown) =>
        typeof document === 'string' ? Effect.flatMap(parseJson(document), decodeDocument) : decodeDocument(document)

      const readDocumentFile = (file: string) =>
        readFile(file).pipe(
          Effect.map((bytes) => new TextDecoder().decode(bytes)),
          Effect.flatMap(readDocument),
        )

      const readImage = (ref: string) =>
        Effect.gen(function* () {
          const image = readImageRef(ref)
          const bytes =
            image.type === 'base64'
              ? yield* Schema.decodeUnknownEffect(Schema.Uint8ArrayFromBase64)(image.data).pipe(
                  Effect.mapError(() => designErrors.IMAGE_UNREADABLE({ref: ref.slice(0, 80)})),
                )
              : yield* readFile(image.path)
          if (!pngSignature(bytes)) return yield* Effect.fail(designErrors.IMAGE_UNREADABLE({ref: ref.slice(0, 80)}))
          return bytes
        })

      const read = (input: FrameInput, scale: number) =>
        Effect.gen(function* () {
          const keyed = yield* api.keyed
          const reader = routeReader(input, keyed)
          const ref = input.link ?? (typeof input.document === 'string' ? input.document : 'attached')
          if (reader.type === 'refused') {
            if (reader.reason === 'link') return yield* Effect.fail(designErrors.FIGMA_LINK())
            if (reader.reason === 'key') return yield* Effect.fail(designErrors.FIGMA_KEY_MISSING())
            return yield* Effect.fail(designErrors.FIGMA_SOURCE())
          }
          if (reader.type === 'rest') {
            const document = yield* api.nodes(reader.link)
            const image = api.render(reader.link, scale)
            return {key: frameKey(reader.link, ref), ref, link: reader.link, document, image} satisfies FrameRead
          }
          const document =
            reader.type === 'document-file'
              ? yield* readDocumentFile(reader.path)
              : yield* readDocument(reader.document)
          const image = readImage(reader.image)
          return {key: frameKey(reader.link, ref), ref, link: reader.link, document, image} satisfies FrameRead
        })

      return {read} satisfies FrameReaderShape
    }),
  )
