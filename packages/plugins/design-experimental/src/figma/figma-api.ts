import {
  Cache,
  Context,
  Duration,
  Effect,
  Exit,
  FileSystem,
  Layer,
  Redacted,
  Request,
  RequestResolver,
  Result,
} from 'effect'
import {z} from 'zod'
import {Headers, HttpClient, type HttpClientResponse} from 'effect/http'
import {Log} from '@conciv/backend-plugin-api/effect'
import {designErrors, type DesignError} from '../errors/errors.js'
import {DOCUMENT_SOURCES} from '../model/tree.js'
import {digest} from '../identity/stamp-machine.js'
import {readPngSize, type Shot} from '../model/shot.js'
import {StoreDb, type StoreDatabase} from '../store/database.js'
import {readRenderKey} from '../store/renders.js'
import {keepShot, readShot} from '../store/shot-cache.js'
import type {DesignRef} from '../tools/schemas.js'
import {FigmaKey} from './figma-key.js'
import {chunkRenderIds, sentBytes, type RenderChunks} from './render-chunks-machine.js'
import {
  FigmaFailureSchema,
  FigmaImageFillsSchema,
  FigmaImagesSchema,
  FigmaMetaSchema,
  FigmaNodesDocumentSchema,
  readVariableNames,
  type FigmaNodesDocument,
  type VariableNames,
} from './figma-schema.js'

export const FIGMA_REST_DESIGN_SOURCE = DOCUMENT_SOURCES.rest

export const FIGMA_API = 'https://api.figma.com/v1'
const TOKEN_HEADER = 'x-figma-token'
const UNAUTHORIZED = 401
const OK = 200
const REDIRECTED = 300
const RENDER_DEADLINE = '10 seconds'
const BYTES_DEADLINE = '10 seconds'
const PNG = 'png'
const SVG = 'svg'
const A_VECTOR_RENDERS_AT_ANY_SCALE = 1
const IDS_APART = ','
const FOR_EXAMPLE = 3
const NONE = 0
const ONE_CHUNK = 1

const A_REQUEST_URI_THE_CDN_WILL_NOT_REFUSE = 7000

const A_COLD_CHUNK_FITS_THE_RENDER_DEADLINE_AT = 60

const A_FILE_RENDERS_THIS_MANY_CALLS_AT_A_TIME = 2

export const FIGMA_IMAGES_CALL = '/v1/images/:key'

export const FIGMA_IMAGE_FILLS_CALL = '/v1/files/:key/images'

export const AN_IMAGE_FILL_EXPIRES =
  'Figma serves an image fill from a link it expires after no more than 14 days, so a caller that wants to keep the picture downloads it rather than keeping the link'

type RenderFormat = typeof PNG | typeof SVG

export const A_NODE_THE_RENDER_DID_NOT_PRODUCE = null

export type ReadNodes = {readonly document: FigmaNodesDocument; readonly render: string | null}

export const FIGMA_NODES_CALL = '/v1/files/:key/nodes'

export const FIGMA_VARIABLES_CALL = '/v1/files/:key/variables/local'

export const FIGMA_META_CALL = '/v1/files/:key/meta'

export type FigmaApi = {
  readonly nodes: (ref: DesignRef) => Effect.Effect<ReadNodes, DesignError>
  readonly variables: (ref: DesignRef) => Effect.Effect<VariableNames, DesignError>
  readonly version: (ref: DesignRef) => Effect.Effect<string | null, DesignError>
  readonly image: (ref: DesignRef, scale: number) => Effect.Effect<Shot | null, DesignError>
  readonly svg: (ref: DesignRef) => Effect.Effect<string | null, DesignError>
  readonly fills: (ref: DesignRef) => Effect.Effect<Readonly<Record<string, string>>, DesignError>
}

export const FigmaApi = Context.Service<FigmaApi>('@conciv/plugin-design-experimental/figma/FigmaApi')

export const refName = (ref: DesignRef): string => `${ref.file}/${ref.node}`

type RenderAsked = Request.Request<string | null, DesignError> & {
  readonly _tag: 'FigmaRender'
  readonly file: string
  readonly node: string
  readonly scale: number
  readonly format: RenderFormat
}

const RenderAsked = Request.tagged<RenderAsked>('FigmaRender')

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

    const readAskedIds = (asked: readonly RenderAsked[]): readonly string[] => [
      ...new Set(asked.map((one) => one.node)),
    ]

    const renderCall = (input: {
      readonly file: string
      readonly scale: number
      readonly format: RenderFormat
      readonly ids: readonly string[]
    }) =>
      `/images/${encodeURIComponent(input.file)}?ids=${input.ids.map((id) => encodeURIComponent(id)).join(IDS_APART)}&format=${input.format}&scale=${input.scale}`

    const renderedUrls = (input: {
      readonly file: string
      readonly scale: number
      readonly format: RenderFormat
      readonly ids: readonly string[]
    }): Effect.Effect<Readonly<Record<string, string | null>>, DesignError> =>
      Effect.gen(function* () {
        const ref: DesignRef = {file: input.file, node: input.ids.join(IDS_APART)}
        const body = yield* answered(renderCall(input), ref).pipe(
          Effect.timeoutOrElse({
            duration: RENDER_DEADLINE,
            orElse: () => Effect.fail(unreachable(ref, 'Figma did not render them in time')),
          }),
        )
        const parsed = FigmaImagesSchema.safeParse(body)
        if (!parsed.success)
          return yield* Effect.fail(
            designErrors.UNPARSED({
              file: `the export of ${refName(ref)}`,
              detail: z.prettifyError(parsed.error),
            }),
          )
        const complaint = parsed.data.err ?? null
        if (complaint !== null) return yield* Effect.fail(unreachable(ref, complaint))
        return parsed.data.images
      })

    const sayWhatCameBack = (input: {
      readonly file: string
      readonly scale: number
      readonly format: RenderFormat
      readonly ids: readonly string[]
      readonly images: Readonly<Record<string, string | null>>
      readonly ms: number
    }): Effect.Effect<void> => {
      const missed = input.ids.filter((id) => (input.images[id] ?? A_NODE_THE_RENDER_DID_NOT_PRODUCE) === null)
      const counted = {
        call: FIGMA_IMAGES_CALL,
        file: input.file,
        format: input.format,
        scale: input.scale,
        asked: input.ids.length,
        rendered: input.ids.length - missed.length,
        missed: missed.length,
        ms: input.ms,
      }
      return missed.length === NONE
        ? Log.info('design asked Figma to render a batch of design nodes and every one of them came back', counted)
        : Log.warn(
            'design asked Figma to render a batch of design nodes and some of them came back with no image at all, which is a node the render did not produce rather than a call that failed, and each of those is answered as holding no picture',
            {...counted, forExample: missed.slice(NONE, FOR_EXAMPLE)},
          )
    }

    const renderBatch = (call: {
      readonly file: string
      readonly scale: number
      readonly format: RenderFormat
      readonly ids: readonly string[]
    }): Effect.Effect<Readonly<Record<string, string | null>>, DesignError> =>
      Effect.gen(function* () {
        const [took, read] = yield* Effect.timed(Effect.result(renderedUrls(call)))
        const ms = Duration.toMillis(took)
        if (Result.isFailure(read)) {
          yield* Log.warn('design asked Figma to render a batch of design nodes and the call itself failed', {
            call: FIGMA_IMAGES_CALL,
            file: call.file,
            format: call.format,
            scale: call.scale,
            asked: call.ids.length,
            ms,
            cause: read.failure.message,
          })
          return yield* Effect.fail(read.failure)
        }
        yield* sayWhatCameBack({...call, images: read.success, ms})
        return read.success
      }).pipe(
        Effect.withSpan('design.picture', {
          attributes: {call: FIGMA_IMAGES_CALL, format: call.format, ids: call.ids.length},
        }),
      )

    const chunksOfTheBatch = (input: {
      readonly file: string
      readonly scale: number
      readonly format: RenderFormat
      readonly ids: readonly string[]
    }): RenderChunks =>
      chunkRenderIds({
        ids: input.ids,
        bytes:
          A_REQUEST_URI_THE_CDN_WILL_NOT_REFUSE -
          (apiUrl.length + renderCall({file: input.file, scale: input.scale, format: input.format, ids: []}).length),
        count: A_COLD_CHUNK_FITS_THE_RENDER_DEADLINE_AT,
      })

    const sayItSplit = (input: {
      readonly file: string
      readonly scale: number
      readonly format: RenderFormat
      readonly ids: readonly string[]
      readonly chunks: RenderChunks
    }): Effect.Effect<void> =>
      input.chunks.length <= ONE_CHUNK
        ? Effect.void
        : Log.info(
            'design split the design nodes it asks Figma to render across more than one call, because one call carrying all of them would be refused for its length or would render past the budget a single call is given, and each call stands or falls on its own',
            {
              call: FIGMA_IMAGES_CALL,
              file: input.file,
              format: input.format,
              scale: input.scale,
              asked: input.ids.length,
              chunks: input.chunks.length,
              ids: input.chunks.map((chunk) => chunk.length),
              bytes: input.chunks.map((chunk) => chunk.reduce((held, id) => held + sentBytes(id), NONE)),
            },
          )

    const waitingByNode = (
      entries: readonly Request.Entry<RenderAsked>[],
    ): ReadonlyMap<string, readonly Request.Entry<RenderAsked>[]> => {
      const waiting = new Map<string, Request.Entry<RenderAsked>[]>()
      for (const entry of entries) {
        const held = waiting.get(entry.request.node)
        if (held === undefined) waiting.set(entry.request.node, [entry])
        else held.push(entry)
      }
      return waiting
    }

    const completeChunk = (input: {
      readonly chunk: readonly string[]
      readonly waiting: ReadonlyMap<string, readonly Request.Entry<RenderAsked>[]>
      readonly read: Result.Result<Readonly<Record<string, string | null>>, DesignError>
    }): void => {
      for (const id of input.chunk)
        for (const entry of input.waiting.get(id) ?? [])
          entry.completeUnsafe(
            Result.isFailure(input.read)
              ? Exit.fail(input.read.failure)
              : Exit.succeed(input.read.success[id] ?? A_NODE_THE_RENDER_DID_NOT_PRODUCE),
          )
    }

    const renders = RequestResolver.makeGrouped<RenderAsked, string>({
      key: ({request}) => `${request.file}|${String(request.scale)}|${request.format}`,
      resolver: (entries) =>
        Effect.gen(function* () {
          const asked = entries.map((entry) => entry.request)
          const [first] = asked
          if (first === undefined) return
          const call = {file: first.file, scale: first.scale, format: first.format}
          const ids = readAskedIds(asked)
          const chunks = chunksOfTheBatch({...call, ids})
          const waiting = waitingByNode(entries)
          yield* sayItSplit({...call, ids, chunks})
          yield* Effect.forEach(
            chunks,
            (chunk) =>
              Effect.map(Effect.result(renderBatch({...call, ids: chunk})), (read) =>
                completeChunk({chunk, waiting, read}),
              ),
            {concurrency: A_FILE_RENDERS_THIS_MANY_CALLS_AT_A_TIME, discard: true},
          )
        }),
    })

    const rendered = (ref: DesignRef, scale: number, format: RenderFormat): Effect.Effect<string | null, DesignError> =>
      Effect.request(RenderAsked({file: ref.file, node: ref.node, scale, format}), renders)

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
          answered(`/files/${encodeURIComponent(ref.file)}/meta`, ref),
          (body) => FigmaMetaSchema.safeParse(body).data?.file.version ?? null,
        ),
      image: (ref, scale) =>
        Effect.gen(function* () {
          const url = yield* rendered(ref, scale, PNG)
          if (url === A_NODE_THE_RENDER_DID_NOT_PRODUCE) return A_NODE_THE_RENDER_DID_NOT_PRODUCE
          const bytes = yield* bytesAt(url, ref)
          const size = readPngSize(bytes)
          if (size === null) return yield* Effect.fail(unreachable(ref, 'what Figma rendered is not a PNG'))
          return {
            producer: {kind: 'rendered', designSource: FIGMA_REST_DESIGN_SOURCE},
            bytes,
            ...size,
            scale,
          } satisfies Shot
        }),
      svg: (ref) =>
        Effect.gen(function* () {
          const url = yield* rendered(ref, A_VECTOR_RENDERS_AT_ANY_SCALE, SVG)
          if (url === A_NODE_THE_RENDER_DID_NOT_PRODUCE) return A_NODE_THE_RENDER_DID_NOT_PRODUCE
          const bytes = yield* bytesAt(url, ref)
          return new TextDecoder().decode(bytes)
        }),
      fills: (ref) =>
        Effect.flatMap(
          answered(`/files/${encodeURIComponent(ref.file)}/images`, ref),
          (body): Effect.Effect<Readonly<Record<string, string>>, DesignError> => {
            const parsed = FigmaImageFillsSchema.safeParse(body)
            return parsed.success
              ? Effect.succeed(parsed.data.meta.images)
              : Effect.fail(
                  designErrors.UNPARSED({
                    file: `the image fills of ${ref.file}`,
                    detail: z.prettifyError(parsed.error),
                  }),
                )
          },
        ),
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
        if (shot === A_NODE_THE_RENDER_DID_NOT_PRODUCE) {
          yield* Log.warn(
            'design asked Figma to render a design node and the render produced no picture of it, so there is nothing to keep and nothing to serve',
            {...picture},
          )
          return A_NODE_THE_RENDER_DID_NOT_PRODUCE
        }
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
      lookup: (picture: Picture): Effect.Effect<Shot | null, DesignError> =>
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
    const pictured = (ref: DesignRef, scale: number): Effect.Effect<Shot | null, DesignError> =>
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
          Effect.tap((shot) =>
            shot === A_NODE_THE_RENDER_DID_NOT_PRODUCE
              ? Cache.invalidate(cache, picture)
              : already
                ? Log.info('design served a design node picture this process already held', {...picture})
                : Effect.void,
          ),
          Effect.tapError(() => Cache.invalidate(cache, picture)),
          Effect.withSpan('design.picture', {attributes: {...picture}}),
        )
      })
    const straightThrough: Pick<FigmaApi, 'version' | 'nodes' | 'variables' | 'svg' | 'fills'> = {
      version: api.version,
      nodes: api.nodes,
      variables: api.variables,
      svg: api.svg,
      fills: api.fills,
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
