import {Context, Effect, Layer, Redacted} from 'effect'
import {Headers, HttpClient, type HttpClientResponse} from 'effect/http'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {DesignRef} from '../tools/schemas.js'
import {FigmaKey} from './figma-key.js'
import {
  FigmaFailureSchema,
  FigmaNodesDocumentSchema,
  FigmaVersionSchema,
  type FigmaNodesDocument,
} from './figma-schema.js'

const FIGMA_API = 'https://api.figma.com/v1'
const TOKEN_HEADER = 'x-figma-token'
const UNAUTHORIZED = 401
const OK = 200
const REDIRECTED = 300

export type FigmaApi = {
  readonly nodes: (ref: DesignRef) => Effect.Effect<FigmaNodesDocument, DesignError>
  readonly version: (ref: DesignRef) => Effect.Effect<string | null, DesignError>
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

  const service: FigmaApi = {
    version: (ref) =>
      Effect.map(
        answered(`/files/${encodeURIComponent(ref.file)}?depth=1`, ref),
        (body) => FigmaVersionSchema.safeParse(body).data?.version ?? null,
      ),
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
