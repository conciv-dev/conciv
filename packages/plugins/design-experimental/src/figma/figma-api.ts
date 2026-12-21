import {Context, Effect, Layer, Redacted} from 'effect'
import {z} from 'zod'
import {Headers, HttpClient, type HttpClientResponse} from 'effect/http'
import {designErrors, type DesignError} from '../errors/errors.js'
import {readPngSize, type Shot} from '../model/shot.js'
import type {DesignRef} from '../tools/schemas.js'
import {FigmaKey} from './figma-key.js'
import {
  FigmaFailureSchema,
  FigmaImagesSchema,
  FigmaNodesDocumentSchema,
  FigmaVersionSchema,
  type FigmaNodesDocument,
} from './figma-schema.js'

const FIGMA_API = 'https://api.figma.com/v1'
const TOKEN_HEADER = 'x-figma-token'
const UNAUTHORIZED = 401
const OK = 200
const REDIRECTED = 300
const RENDER_DEADLINE = '10 seconds'
const BYTES_DEADLINE = '10 seconds'
const PNG = 'png'

export type FigmaApi = {
  readonly nodes: (ref: DesignRef) => Effect.Effect<FigmaNodesDocument, DesignError>
  readonly version: (ref: DesignRef) => Effect.Effect<string | null, DesignError>
  readonly image: (ref: DesignRef, scale: number) => Effect.Effect<Shot, DesignError>
}

export const FigmaApi = Context.Service<FigmaApi>('@conciv/plugin-design-experimental/figma/FigmaApi')

export const refName = (ref: DesignRef): string => `${ref.file}/${ref.node}`

const unreachable = (ref: DesignRef, detail: string) =>
  designErrors.SOURCE_UNREACHABLE({ref: `${refName(ref)}: ${detail}`})

const said = (response: HttpClientResponse.HttpClientResponse) =>
  response.json.pipe(
    Effect.map((body) => {
      const failure = FigmaFailureSchema.safeParse(body)
      return failure.success ? (failure.data.err ?? failure.data.message ?? null) : null
    }),
    Effect.orElseSucceed(() => null),
  )

const refused = (response: HttpClientResponse.HttpClientResponse, ref: DesignRef) =>
  Effect.flatMap(said(response), (spoken): Effect.Effect<never, DesignError> => {
    const detail = spoken ?? `status ${response.status}`
    if (response.status === UNAUTHORIZED || detail.toLowerCase().includes('token'))
      return Effect.fail(designErrors.KEY_REFUSED())
    return Effect.fail(unreachable(ref, `Figma answered ${response.status}: ${detail}`))
  })

const make = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient
  const key = yield* FigmaKey

  const token = Effect.flatMap(key.read, (found) =>
    found === null ? Effect.fail(designErrors.KEY_REFUSED()) : Effect.succeed(found),
  )

  const answered = (path: string, ref: DesignRef) =>
    Effect.gen(function* () {
      const secret = yield* token
      const response = yield* client
        .get(`${FIGMA_API}${path}`, {headers: {[TOKEN_HEADER]: Redacted.value(secret)}})
        .pipe(
          Effect.provideServiceEffect(
            Headers.CurrentRedactedNames,
            Effect.map(Effect.service(Headers.CurrentRedactedNames), (names) => [...names, TOKEN_HEADER]),
          ),
          Effect.mapError((cause) => unreachable(ref, cause.message)),
        )
      if (response.status < OK || response.status >= REDIRECTED) return yield* refused(response, ref)
      return yield* response.json.pipe(Effect.mapError(() => unreachable(ref, 'Figma sent no JSON')))
    })

  const rendered = (ref: DesignRef, scale: number) =>
    Effect.gen(function* () {
      const body = yield* answered(
        `/images/${encodeURIComponent(ref.file)}?ids=${encodeURIComponent(ref.node)}&format=${PNG}&scale=${scale}`,
        ref,
      ).pipe(
        Effect.timeoutOrElse({
          duration: RENDER_DEADLINE,
          orElse: () => Effect.fail(unreachable(ref, 'Figma did not render it in time')),
        }),
      )
      const parsed = FigmaImagesSchema.safeParse(body)
      if (!parsed.success)
        return yield* Effect.fail(
          designErrors.UNPARSED({file: `the export of ${refName(ref)}`, detail: z.prettifyError(parsed.error)}),
        )
      const complaint = parsed.data.err ?? null
      if (complaint !== null) return yield* Effect.fail(unreachable(ref, complaint))
      const url = parsed.data.images[ref.node] ?? null
      if (url === null) return yield* Effect.fail(unreachable(ref, 'Figma rendered no image for that node'))
      return url
    })

  const bytesAt = (url: string, ref: DesignRef) =>
    Effect.gen(function* () {
      const response = yield* client
        .get(url)
        .pipe(Effect.mapError((cause) => unreachable(ref, `the rendered image could not be fetched: ${cause.message}`)))
      if (response.status < OK || response.status >= REDIRECTED)
        return yield* Effect.fail(unreachable(ref, `the rendered image answered ${response.status}`))
      const buffer = yield* response.arrayBuffer.pipe(
        Effect.mapError(() => unreachable(ref, 'the rendered image sent no bytes')),
      )
      return new Uint8Array(buffer)
    }).pipe(
      Effect.timeoutOrElse({
        duration: BYTES_DEADLINE,
        orElse: () => Effect.fail(unreachable(ref, 'the rendered image did not arrive in time')),
      }),
    )

  const service: FigmaApi = {
    version: (ref) =>
      Effect.map(
        answered(`/files/${encodeURIComponent(ref.file)}?depth=1`, ref),
        (body) => FigmaVersionSchema.safeParse(body).data?.version ?? null,
      ),
    image: (ref, scale) =>
      Effect.gen(function* () {
        const url = yield* rendered(ref, scale)
        const bytes = yield* bytesAt(url, ref)
        const size = readPngSize(bytes)
        if (size === null) return yield* Effect.fail(unreachable(ref, 'what Figma rendered is not a PNG'))
        return {bytes, width: size.width, height: size.height, scale} satisfies Shot
      }),
    nodes: (ref) =>
      Effect.flatMap(
        answered(`/files/${encodeURIComponent(ref.file)}/nodes?ids=${encodeURIComponent(ref.node)}`, ref),
        (body) => readNodesDocument(body, ref),
      ),
  }
  return service
})

export const readNodesDocument = (body: unknown, ref: DesignRef): Effect.Effect<FigmaNodesDocument, DesignError> => {
  const parsed = FigmaNodesDocumentSchema.safeParse(body)
  return parsed.success
    ? Effect.succeed(parsed.data)
    : Effect.fail(designErrors.UNPARSED({file: `the design at ${refName(ref)}`, detail: parsed.error.message}))
}

export const figmaApiLayer = Layer.effect(FigmaApi)(make)
