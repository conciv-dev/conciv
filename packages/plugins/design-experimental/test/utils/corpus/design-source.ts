import {Effect, Layer} from 'effect'
import {designErrors, type DesignError} from '../../../src/errors/errors.js'
import {pickFrame, readFomTree} from '../../../src/figma/fom-reader.js'
import type {FomNode} from '../../../src/model/nodes.js'
import {readPngSize} from '../../../src/model/shot.js'
import {JUST_READ, keepServed, type Served, type Tree} from '../../../src/model/tree.js'
import {DesignSource, type Exported} from '../../../src/services/design-source.js'
import {unreachedShot} from '../../../src/shots/design-shots.js'
import {readStoredDesign} from '../../../src/store/design-cache.js'
import {StoreDb, type StoreDatabase} from '../../../src/store/mapping-store.js'
import type {DesignRef} from '../../../src/tools/schemas.js'
import {livePairOfDesign, readLiveDesign} from '../live/live-pair.js'
import {loadPlaygroundExport, playgroundPairOfDesign, readPlaygroundDesign} from '../playground/playground-pair.js'
import {CORPUS_PAGES, loadDesignTree, loadRecordedShot, readFomDocument} from './corpus.js'

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

const designs = (): ReadonlySet<string> => new Set(CORPUS_PAGES.map((entry) => entry.design))

export const corpusDesigns = (): readonly string[] => [...designs()].toSorted()

const readFile = (file: string): Effect.Effect<Tree<FomNode>, ReturnType<typeof designErrors.SOURCE_UNREACHABLE>> =>
  designs().has(file)
    ? Effect.tryPromise({
        try: () => loadDesignTree(file),
        catch: (cause) => designErrors.SOURCE_UNREACHABLE({ref: `${file}: ${readDetail(cause)}`}),
      })
    : Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: file}))

export const CORPUS_DOOR = 'the recorded corpus'

const RECORDED_READ: Served = {door: CORPUS_DOOR, read: 'fresh', age: JUST_READ}

const RECORDED_SCALE = 1

const SCALED = 'it holds the pictures it recorded, taken at the scale the design was rendered at and at no other'

const NOT_A_PNG = 'the recording it holds for that node is not a PNG'

const recordedShotName = (ref: DesignRef): string => `${ref.file}-${ref.node.replaceAll(':', '-')}`

const recordedExport = (ref: DesignRef): Promise<Uint8Array> => {
  const playground = playgroundPairOfDesign(ref)
  return playground === null ? loadRecordedShot(recordedShotName(ref)) : loadPlaygroundExport(playground)
}

const shootRecorded = (input: {
  readonly ref: DesignRef
  readonly scale: number
  readonly deadline: {readonly ms: number}
}): Effect.Effect<Exported> => {
  const unreached = (reason: string) => unreachedShot({door: CORPUS_DOOR, ref: input.ref, scale: input.scale, reason})
  if (input.scale !== RECORDED_SCALE) return unreached(SCALED)
  return Effect.tryPromise({
    try: () => recordedExport(input.ref),
    catch: (cause) => readDetail(cause),
  }).pipe(
    Effect.flatMap((bytes) => {
      const size = readPngSize(bytes)
      return size === null
        ? unreached(NOT_A_PNG)
        : Effect.succeed<Exported>({shot: {bytes, width: size.width, height: size.height, scale: RECORDED_SCALE}})
    }),
    Effect.catch((reason) => unreached(reason)),
    Effect.timeoutOrElse({
      duration: input.deadline.ms,
      orElse: () => unreached('it did not read the recording in time'),
    }),
  )
}

export const corpusDesignSource: DesignSource = {
  read: (input) =>
    'pasted' in input
      ? Effect.try({
          try: () => readFomDocument(input.pasted),
          catch: (cause) => designErrors.UNPARSED({file: 'the pasted design', detail: readDetail(cause)}),
        })
      : Effect.map(readFile(input.ref.file), (tree) => keepServed(tree, RECORDED_READ)),
  shoot: shootRecorded,
}

const readStored = (db: StoreDatabase, ref: DesignRef): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.flatMap(readStoredDesign({db, ref}), (document): Effect.Effect<Tree<FomNode>, DesignError> => {
    if (document === null) return Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: ref.file}))
    const frame = pickFrame(document, ref.node)
    if (frame === null) return Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: `${ref.file} ${ref.node}`}))
    return Effect.try({
      try: () => readFomTree(frame),
      catch: (cause) => designErrors.UNPARSED({file: ref.file, detail: readDetail(cause)}),
    })
  })

const readRecorded = (db: StoreDatabase, ref: DesignRef): Effect.Effect<Tree<FomNode>, DesignError> => {
  if (designs().has(ref.file)) return readFile(ref.file)
  const playground = playgroundPairOfDesign(ref)
  if (playground !== null) return readPlaygroundDesign(playground)
  const pair = livePairOfDesign(ref)
  return pair === null ? readStored(db, ref) : readLiveDesign(pair)
}

const recordedDesignSource = (db: StoreDatabase): DesignSource => ({
  shoot: shootRecorded,
  read: (input) => ('pasted' in input ? corpusDesignSource.read(input) : readRecorded(db, input.ref)),
})

export const recordedDesignSourceLayer: Layer.Layer<DesignSource, never, StoreDatabase> = Layer.effect(DesignSource)(
  Effect.map(StoreDb, recordedDesignSource),
)
