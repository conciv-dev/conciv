import {uniq} from 'es-toolkit'
import {Context, Effect, FileSystem, Layer, Option, Path} from 'effect'
import type {EvlogError} from 'evlog'
import {causeFrom, designErrors} from '../errors/errors.js'
import {FigmaApi} from '../figma/figma-api.js'
import type {FigmaLink} from '../figma/link-machine.js'
import type {Design} from '../model/design.js'
import {Png} from '../raster/raster.js'
import {RasterMachine, type Bitmap} from '../raster/raster-machine.js'
import type {Tolerances} from '../tolerances.js'
import {AssetsMachine} from './assets-machine.js'
import {FillStackMachine} from './fill-stack-machine.js'

type Fetched = {readonly files: readonly AssetsMachine.AssetFile[]; readonly notes: readonly string[]}

export interface DesignAssetsShape {
  readonly write: (
    design: Design,
    image: Uint8Array,
  ) => Effect.Effect<{readonly design: Design; readonly line: string}, EvlogError>
}

export const DesignAssets = Context.Service<DesignAssetsShape>('@conciv/plugin-design/DesignAssets')

const EXPORTS: readonly AssetsMachine.Ext[] = ['png', 'svg']

const loadPhoton = Effect.tryPromise({
  try: () => import('@silvia-odwyer/photon-node'),
  catch: (cause) => designErrors.RASTER({detail: 'the image decoder did not load', ...causeFrom(cause)}),
})

export const designAssetsLayer = (input: {
  readonly project: string
  readonly storage: string
  readonly rules: Tolerances
}) =>
  Layer.effect(DesignAssets)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const api = yield* FigmaApi
      const png = yield* Png
      const photon = yield* Effect.cached(loadPhoton)

      const unwritable = (file: string) => (cause: {readonly message: string}) =>
        designErrors.UNWRITABLE({file, detail: cause.message})

      const decodeAny = (bytes: Uint8Array) =>
        Effect.gen(function* () {
          const library = yield* photon
          return yield* Effect.try({
            try: (): Bitmap => {
              const decoded = library.PhotonImage.new_from_byteslice(bytes)
              const bitmap = {width: decoded.get_width(), height: decoded.get_height(), data: decoded.get_raw_pixels()}
              decoded.free()
              return bitmap
            },
            catch: (cause) => designErrors.RASTER({detail: 'an image fill could not be decoded', ...causeFrom(cause)}),
          })
        })

      const fromCache = (folder: string, wanted: readonly AssetsMachine.Wanted[]) =>
        Effect.map(
          Effect.forEach(wanted, (entry) =>
            Effect.gen(function* () {
              const names = AssetsMachine.cacheNames(entry)
              const found = yield* Effect.findFirst(names, (name) =>
                fs.exists(path.join(folder, name)).pipe(Effect.orElseSucceed(() => false)),
              )
              if (Option.isNone(found)) return null
              const bytes = yield* fs.readFile(path.join(folder, found.value)).pipe(Effect.option)
              return Option.isNone(bytes) ? null : {id: entry.id, file: found.value, bytes: bytes.value}
            }),
          ),
          (read) => (read.every((entry) => entry !== null) ? read.flatMap((entry) => entry ?? []) : null),
        )

      const urls = (
        link: FigmaLink,
        ext: AssetsMachine.Ext,
        ids: readonly string[],
        size: number,
        scale: number,
      ): Effect.Effect<Readonly<Record<string, string | null>>, EvlogError> =>
        Effect.gen(function* () {
          const found: Record<string, string | null> = {}
          for (const batch of AssetsMachine.batches(ids, size)) {
            const answer = yield* api.images({link, ids: batch, format: ext, scale})
            if (answer.type === 'too-long') {
              const smaller = AssetsMachine.halved(size)
              if (smaller === null)
                return yield* Effect.fail(designErrors.FIGMA_REQUEST({detail: 'Figma answered 414'}))
              return yield* urls(link, ext, ids, smaller, scale)
            }
            Object.assign(found, answer.urls)
          }
          return found
        })

      const downloads = (link: FigmaLink, entries: readonly (readonly [string, string | null])[]) =>
        Effect.map(
          Effect.forEach(entries, ([key, url]) =>
            url === null
              ? Effect.succeed(null)
              : Effect.map(Effect.option(api.download(url, link)), (bytes) =>
                  Option.isNone(bytes) ? null : ([key, bytes.value] as const),
                ),
          ),
          (pairs) => pairs.flatMap((pair) => (pair === null ? [] : [pair])),
        )

      const flattened = (link: FigmaLink, stacks: readonly AssetsMachine.Wanted[], scale: number) =>
        Effect.gen(function* () {
          if (stacks.length === 0) return {files: [], notes: []} satisfies Fetched
          const fills = yield* api.imageFills(link)
          const refs = uniq(stacks.flatMap((entry) => FillStackMachine.imageRefs(entry.stack ?? [])))
          const fetched = yield* downloads(
            link,
            refs.map((ref) => [ref, fills[ref] ?? null] as const),
          )
          const decoded = yield* Effect.forEach(fetched, ([ref, bytes]) =>
            Effect.map(Effect.option(decodeAny(bytes)), (bitmap) =>
              Option.isNone(bitmap) ? [] : [[ref, bitmap.value] as const],
            ),
          )
          const images = Object.fromEntries(decoded.flat())
          const done = yield* Effect.forEach(stacks, (entry) => {
            const size = FillStackMachine.canvasSize(
              {w: entry.box.w / scale, h: entry.box.h / scale},
              input.rules.assetScale,
            )
            const flat = FillStackMachine.flatten({
              id: entry.id,
              layers: entry.stack ?? [],
              images,
              ...size,
              backdrop: entry.backdrop,
              assetScale: input.rules.assetScale,
            })
            return Effect.map(png.encode(flat.bitmap), (bytes) => ({
              file: {id: entry.id, file: AssetsMachine.fileName(entry.id, 'png'), bytes},
              notes: flat.notes,
            }))
          })
          return {files: done.map((each) => each.file), notes: done.flatMap((each) => each.notes)} satisfies Fetched
        })

      const fromRest = (design: Design, wanted: readonly AssetsMachine.Wanted[]) =>
        Effect.gen(function* () {
          const {fileKey, nodeId} = design.source
          if (fileKey === null)
            return yield* Effect.fail(designErrors.FIGMA_REQUEST({detail: 'the design has no Figma file key'}))
          if (!(yield* api.keyed)) return yield* Effect.fail(designErrors.FIGMA_REQUEST({detail: 'no FIGMA_API_KEY'}))
          const link = {fileKey, nodeId}
          const exported = yield* Effect.forEach(EXPORTS, (ext) => {
            const ids = AssetsMachine.exportIds(wanted, ext)
            if (ids.length === 0) return Effect.succeed([])
            return Effect.flatMap(urls(link, ext, ids, ids.length, design.scale), (found) =>
              Effect.map(downloads(link, Object.entries(found)), (pairs) =>
                pairs.map(([id, bytes]) => ({id, file: AssetsMachine.fileName(id, ext), bytes})),
              ),
            )
          })
          const stacks = yield* flattened(
            link,
            wanted.filter((entry) => entry.stack !== null),
            design.scale,
          )
          return {files: [...exported.flat(), ...stacks.files], notes: stacks.notes} satisfies Fetched
        })

      const crops = (design: Design, image: Uint8Array, wanted: readonly AssetsMachine.Wanted[]) =>
        Effect.gen(function* () {
          if (wanted.length === 0) return []
          const frame = yield* png.decode(image)
          const ratio = frame.width / design.viewport.width
          return yield* Effect.forEach(
            wanted.flatMap((entry) => {
              const box = AssetsMachine.cropBox(entry.box, ratio)
              return box === null ? [] : [{id: entry.id, box}]
            }),
            ({id, box}) =>
              Effect.map(png.encode(RasterMachine.crop(frame, box)), (bytes) => ({
                id,
                file: AssetsMachine.fileName(id, 'png'),
                bytes,
              })),
          )
        })

      const save = (folders: readonly string[], files: readonly AssetsMachine.AssetFile[]) =>
        Effect.forEach(
          folders,
          (folder) =>
            Effect.andThen(
              fs.makeDirectory(folder, {recursive: true}).pipe(Effect.mapError(unwritable(folder))),
              Effect.forEach(
                files,
                (file) => {
                  const target = path.join(folder, file.file)
                  return fs.writeFile(target, file.bytes).pipe(Effect.mapError(unwritable(target)))
                },
                {discard: true},
              ),
            ),
          {discard: true},
        )

      const write: DesignAssetsShape['write'] = (design, image) =>
        Effect.gen(function* () {
          const wanted = AssetsMachine.wantedAssets(design.root)
          if (wanted.length === 0)
            return {design, line: AssetsMachine.assetsLine({files: [], wanted: 0, source: {type: 'cache'}, notes: []})}
          const cacheFolder = path.join(input.storage, 'assets', design.id)
          const cached = yield* fromCache(cacheFolder, wanted)
          const rest =
            cached === null
              ? yield* fromRest(design, wanted).pipe(
                  Effect.map((fetched) => ({...fetched, why: null})),
                  Effect.catch((failure) => Effect.succeed({files: [], notes: [], why: failure.message})),
                )
              : null
          const exported = cached ?? rest?.files ?? []
          const cropped = yield* crops(
            design,
            image,
            wanted.filter((entry) => entry.stack === null && !exported.some((file) => file.id === entry.id)),
          )
          const files = [...exported, ...cropped]
          yield* save([path.join(input.project, AssetsMachine.PUBLIC_FOLDER), cacheFolder], files)
          const source: AssetsMachine.Source =
            rest === null
              ? {type: 'cache'}
              : {type: 'rest', exported: exported.length, cropped: cropped.length, why: rest.why}
          return {
            design: {...design, root: AssetsMachine.withAssets(design.root, files, wanted)},
            line: AssetsMachine.assetsLine({files, wanted: wanted.length, source, notes: rest?.notes ?? []}),
          }
        })

      return {write} satisfies DesignAssetsShape
    }),
  )
