import {Cache, Context, Effect, FileSystem, Layer, Redacted, Result} from 'effect'
import {z} from 'zod'
import {Headers, HttpClient, type HttpClientResponse} from 'effect/http'
import {Log} from '@conciv/backend-plugin-api/effect'
import {designErrors, type DesignError} from '../errors/errors.js'
import {digest} from '../identity/stamp-machine.js'
import {readPngSize, type Shot} from '../model/shot.js'
import {StoreDb, type StoreDatabase} from '../store/mapping-store.js'
import {keepShot, readRenderKey, readShot} from '../store/shot-cache.js'
import type {DesignRef} from '../tools/schemas.js'
import {FigmaKey} from './figma-key.js'
import {
  FigmaFailureSchema,
  FigmaImagesSchema,
  FigmaNodesDocumentSchema,
  FigmaVersionSchema,
  readVariableNames,
  type FigmaNodesDocument,
  type VariableNames,
} from './figma-schema.js'

export const FIGMA_API = 'https://api.figma.com/v1'
const TOKEN_HEADER = 'x-figma-token'
const UNAUTHORIZED = 401
const OK = 200
const REDIRECTED = 300
const RENDER_DEADLINE = '10 seconds'
const BYTES_DEADLINE = '10 seconds'
const PNG = 'png'

export type ReadNodes = {readonly document: FigmaNodesDocument; readonly render: string | null}

export const FIGMA_NODES_CALL = '/v1/files/:key/nodes'

export const FIGMA_VARIABLES_CALL = '/v1/files/:key/variables/local'

export type FigmaApi = {
  readonly nodes: (ref: DesignRef) => Effect.Effect<ReadNodes, DesignError>
  readonly variables: (ref: DesignRef) => Effect.Effect<VariableNames, DesignError>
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

const make = (apiUrl: string) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient
    const key = yield* FigmaKey

    const token = Effect.flatMap(key.read, (found) =>
      found === null ? Effect.fail(designErrors.KEY_REFUSED()) : Effect.succeed(found),
    )

    const answered = (path: string, ref: DesignRef) =>
      Effect.gen(function* () {
        const secret = yield* token
        const response = yield* client
          .get(`${apiUrl}${path}`, {headers: {[TOKEN_HEADER]: Redacted.value(secret)}})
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
          .pipe(
            Effect.mapError((cause) => unreachable(ref, `the rendered image could not be fetched: ${cause.message}`)),
          )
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
      variables: (ref) =>
        Effect.flatMap(
          answered(`/files/${encodeURIComponent(ref.file)}/variables/local`, ref),
          (body): Effect.Effect<VariableNames, DesignError> => {
            const names = readVariableNames(body)
            return names === null
              ? Effect.fail(
                  designErrors.UNPARSED({
                    file: `the variables of ${refName(ref)}`,
                    detail: `${FIGMA_VARIABLES_CALL} answered no meta.variables table`,
                  }),
                )
              : Effect.succeed(names)
          },
        ),
      nodes: (ref) =>
        Effect.flatMap(
          answered(`/files/${encodeURIComponent(ref.file)}/nodes?ids=${encodeURIComponent(ref.node)}`, ref),
          (body) => Effect.map(readNodesDocument(body, ref), (document) => ({document, render: mintRender(body, ref)})),
        ),
    }
    return service
  })

const RawNodesSchema = z.object({
  nodes: z.record(z.string(), z.object({document: z.unknown()}).nullable()),
})

const sortedKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortedKeys)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.keys(value)
      .toSorted()
      .map((key) => [key, sortedKeys(Reflect.get(value, key))]),
  )
}

const mintRender = (body: unknown, ref: DesignRef): string | null => {
  const raw = RawNodesSchema.safeParse(body).data?.nodes[ref.node]?.document
  return raw === undefined ? null : digest([JSON.stringify(sortedKeys(raw))])
}

export const readNodesDocument = (body: unknown, ref: DesignRef): Effect.Effect<FigmaNodesDocument, DesignError> => {
  const parsed = FigmaNodesDocumentSchema.safeParse(body)
  return parsed.success
    ? Effect.succeed(parsed.data)
    : Effect.fail(designErrors.UNPARSED({file: `the design at ${refName(ref)}`, detail: parsed.error.message}))
}

const MEMORY_PICTURES = 64

const MEMORY_LIFE = '1 hour'

type Picture = {
  readonly file: string
  readonly node: string
  readonly render: string
  readonly scale: number
}

const cachedFigmaApi = (input: {
  readonly api: FigmaApi
  readonly db: StoreDatabase
  readonly directory: string
}): Effect.Effect<FigmaApi, never, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const {api, db, directory} = input
    const fs = yield* FileSystem.FileSystem
    const onDisk = <Value, Error>(work: Effect.Effect<Value, Error, FileSystem.FileSystem>) =>
      Effect.provideService(work, FileSystem.FileSystem, fs)
    const fetched = (picture: Picture) =>
      Effect.gen(function* () {
        const shot = yield* api.image({file: picture.file, node: picture.node}, picture.scale)
        const kept = yield* Effect.result(onDisk(keepShot({db, directory, ...picture, shot})))
        if (Result.isFailure(kept))
          yield* Log.warn(
            'design rendered a design node and could not keep that picture, the next call renders again',
            {
              ...picture,
              cause: kept.failure.message,
            },
          )
        yield* Log.info('design asked Figma to render a design node, no store held that picture', {
          ...picture,
          image: Result.isSuccess(kept) ? kept.success : null,
        })
        return shot
      })
    const cache = yield* Cache.make({
      capacity: MEMORY_PICTURES,
      timeToLive: MEMORY_LIFE,
      lookup: (picture: Picture): Effect.Effect<Shot, DesignError> =>
        Effect.gen(function* () {
          const held = yield* onDisk(readShot({db, directory, ...picture}))
          if (held.state === 'unheld') {
            yield* Log.debug('design held no picture of this design node and asks Figma for one', {
              ...picture,
              why: held.why,
            })
            return yield* fetched(picture)
          }
          yield* Log.info('design served a design node picture the store already held', {
            ...picture,
            image: held.digest,
          })
          return held.shot
        }),
    })
    const pictured = (ref: DesignRef, scale: number): Effect.Effect<Shot, DesignError> =>
      Effect.gen(function* () {
        const render = yield* readRenderKey({db, ref})
        if (render === null) {
          yield* Log.info(
            'design holds no read of this design node or of one containing it, so its picture could not be freshness-checked and Figma rendered it again',
            {file: ref.file, node: ref.node, scale},
          )
          return yield* api.image(ref, scale)
        }
        const picture: Picture = {file: ref.file, node: ref.node, render, scale}
        const already = yield* Cache.has(cache, picture)
        return yield* Cache.get(cache, picture).pipe(
          Effect.tap(() =>
            already
              ? Log.info('design served a design node picture this process already held', {...picture})
              : Effect.void,
          ),
          Effect.tapError(() => Cache.invalidate(cache, picture)),
          Effect.withSpan('design.picture', {attributes: {...picture}}),
        )
      })
    const straightThrough: Pick<FigmaApi, 'version' | 'nodes' | 'variables'> = {
      version: api.version,
      nodes: api.nodes,
      variables: api.variables,
    }
    return {...straightThrough, image: pictured}
  })

export const cachedFigmaApiLayer = (input: {readonly directory: string; readonly apiUrl: string}) =>
  Layer.effect(FigmaApi)(
    Effect.gen(function* () {
      const api = yield* make(input.apiUrl)
      const db = yield* StoreDb
      return yield* cachedFigmaApi({api, db, directory: input.directory})
    }),
  )
