import {Effect, Layer} from 'effect'
import {designErrors} from '../../../src/errors/errors.js'
import type {FomNode} from '../../../src/model/nodes.js'
import {readPngSize} from '../../../src/model/shot.js'
import {JUST_READ, keepServed, type Served, type Tree} from '../../../src/model/tree.js'
import {DesignSource, type Exported} from '../../../src/services/design-source.js'
import {unreachedShot} from '../../../src/shots/design-shots.js'
import type {DesignRef} from '../../../src/tools/schemas.js'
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

const shootRecorded = (input: {
  readonly ref: DesignRef
  readonly scale: number
  readonly deadline: {readonly ms: number}
}): Effect.Effect<Exported> => {
  const unreached = (reason: string) => unreachedShot({door: CORPUS_DOOR, ref: input.ref, scale: input.scale, reason})
  if (input.scale !== RECORDED_SCALE) return unreached(SCALED)
  return Effect.tryPromise({
    try: () => loadRecordedShot(recordedShotName(input.ref)),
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

export const corpusDesignSourceLayer = Layer.succeed(DesignSource)(corpusDesignSource)
