import {Context, Effect, Layer, Redacted, Schema} from 'effect'
import {Headers, HttpClient, type HttpClientResponse} from 'effect/http'
import type {EvlogError} from 'evlog'
import {designErrors} from '../errors/errors.js'
import {readRefusal, type FigmaLink} from './link-machine.js'
import {
  FigmaFailure,
  FigmaImageFills,
  FigmaImages,
  FigmaNodesDocument,
  FigmaVariables,
  type FigmaNodesDocument as NodesDocument,
} from './figma-schema.js'

const FIGMA_API = 'https://api.figma.com/v1'
const URI_TOO_LONG = 414
const TOKEN_HEADER = 'x-figma-token'

export interface FigmaKeyShape {
  readonly read: Effect.Effect<Redacted.Redacted<string> | null, EvlogError>
}

export const FigmaKey = Context.Service<FigmaKeyShape>('@conciv/plugin-design/FigmaKey')

export type Rendered = {readonly [id: string]: string | null}

export type ImageBatch = {readonly type: 'rendered'; readonly urls: Rendered} | {readonly type: 'too-long'}

export interface FigmaApiShape {
  readonly keyed: Effect.Effect<boolean, EvlogError>
  readonly nodes: (link: FigmaLink) => Effect.Effect<NodesDocument, EvlogError>
  readonly render: (link: FigmaLink, scale: number) => Effect.Effect<Uint8Array, EvlogError>
  readonly variables: (link: FigmaLink) => Effect.Effect<Readonly<Record<string, string>>, EvlogError>
  readonly images: (input: {
    readonly link: FigmaLink
    readonly ids: readonly string[]
    readonly format: 'png' | 'svg'
    readonly scale: number
  }) => Effect.Effect<ImageBatch, EvlogError>
  readonly imageFills: (link: FigmaLink) => Effect.Effect<Readonly<Record<string, string>>, EvlogError>
  readonly download: (url: string, link: FigmaLink) => Effect.Effect<Uint8Array, EvlogError>
}

export const FigmaApi = Context.Service<FigmaApiShape>('@conciv/plugin-design/FigmaApi')

const make = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient
  const key = yield* FigmaKey

  const token = Effect.flatMap(key.read, (found) =>
    found === null ? Effect.fail(designErrors.FIGMA_KEY_MISSING()) : Effect.succeed(found),
  )

  const refused = (response: HttpClientResponse.HttpClientResponse, link: FigmaLink) =>
    response.json.pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(FigmaFailure)),
      Effect.map((body) => body.err ?? body.message),
      Effect.orElseSucceed(() => undefined),
      Effect.flatMap((said): Effect.Effect<never, EvlogError> => {
        const refusal = readRefusal({status: response.status, said, link})
        if (refusal.type === 'token') return Effect.fail(designErrors.FIGMA_TOKEN({detail: refusal.detail}))
        return Effect.fail(designErrors.FIGMA_REQUEST({detail: refusal.detail}))
      }),
    )

  const answer = (path: string, link: FigmaLink) =>
    Effect.gen(function* () {
      const secret = yield* token
      const response = yield* client
        .get(`${FIGMA_API}${path}`, {headers: {[TOKEN_HEADER]: Redacted.value(secret)}})
        .pipe(
          Effect.provideServiceEffect(
            Headers.CurrentRedactedNames,
            Effect.map(Effect.service(Headers.CurrentRedactedNames), (names) => [...names, TOKEN_HEADER]),
          ),
          Effect.mapError((cause) =>
            designErrors.FIGMA_REQUEST({detail: `Figma did not answer for ${link.nodeId}: ${cause.message}`}),
          ),
        )
      if (response.status === URI_TOO_LONG || (response.status >= 200 && response.status < 300)) return response
      return yield* refused(response, link)
    })

  const decoded = <A, I>(schema: Schema.Codec<A, I>, path: string, link: FigmaLink) =>
    Effect.gen(function* () {
      const response = yield* answer(path, link)
      if (response.status === URI_TOO_LONG) return yield* refused(response, link)
      const body = yield* response.json.pipe(
        Effect.mapError((cause) =>
          designErrors.FIGMA_REQUEST({detail: `Figma sent no JSON for ${link.nodeId}`, cause}),
        ),
      )
      return yield* Schema.decodeUnknownEffect(schema)(body).pipe(
        Effect.mapError((cause) => designErrors.FIGMA_DOCUMENT({detail: cause.message, cause})),
      )
    })

  const download = (url: string, link: FigmaLink) =>
    Effect.gen(function* () {
      const response = yield* client
        .get(url)
        .pipe(
          Effect.mapError((cause) =>
            designErrors.FIGMA_REQUEST({detail: `Figma storage did not answer for ${link.nodeId}`, cause}),
          ),
        )
      if (response.status < 200 || response.status >= 300)
        return yield* Effect.fail(
          designErrors.FIGMA_REQUEST({detail: `Figma storage answered ${response.status} for ${link.nodeId}`}),
        )
      const bytes = yield* response.arrayBuffer.pipe(
        Effect.mapError((cause) =>
          designErrors.FIGMA_REQUEST({detail: `Figma storage sent no body for ${link.nodeId}`, cause}),
        ),
      )
      return new Uint8Array(bytes)
    })

  const ids = (list: readonly string[]) => encodeURIComponent(list.join(','))

  const service: FigmaApiShape = {
    keyed: Effect.map(key.read, (found) => found !== null),
    nodes: (link) => decoded(FigmaNodesDocument, `/files/${link.fileKey}/nodes?ids=${ids([link.nodeId])}`, link),
    render: (link, scale) =>
      decoded(FigmaImages, `/images/${link.fileKey}?ids=${ids([link.nodeId])}&format=png&scale=${scale}`, link).pipe(
        Effect.flatMap((rendered) => {
          const url = rendered.images[link.nodeId]
          if (url === undefined || url === null)
            return Effect.fail(designErrors.FIGMA_REQUEST({detail: `Figma rendered no image for ${link.nodeId}`}))
          return download(url, link)
        }),
      ),
    variables: (link) =>
      decoded(FigmaVariables, `/files/${link.fileKey}/variables/local`, link).pipe(
        Effect.map((body) =>
          Object.fromEntries(Object.entries(body.meta.variables).map(([id, entry]) => [id, entry.name])),
        ),
      ),
    images: (input) =>
      Effect.gen(function* () {
        const path = `/images/${input.link.fileKey}?ids=${ids(input.ids)}&format=${input.format}${input.format === 'png' ? `&scale=${input.scale}` : ''}`
        const response = yield* answer(path, input.link)
        if (response.status === URI_TOO_LONG) return {type: 'too-long'} satisfies ImageBatch
        const body = yield* response.json.pipe(
          Effect.mapError((cause) => designErrors.FIGMA_REQUEST({detail: 'Figma sent no JSON for the images', cause})),
        )
        const rendered = yield* Schema.decodeUnknownEffect(FigmaImages)(body).pipe(
          Effect.mapError((cause) => designErrors.FIGMA_DOCUMENT({detail: cause.message, cause})),
        )
        return {type: 'rendered', urls: rendered.images} satisfies ImageBatch
      }),
    imageFills: (link) =>
      decoded(FigmaImageFills, `/files/${link.fileKey}/images`, link).pipe(Effect.map((body) => body.meta.images)),
    download,
  }
  return service
})

export const figmaApiLayer = Layer.effect(FigmaApi)(make)
