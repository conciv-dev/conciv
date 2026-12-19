import {Effect, Layer} from 'effect'
import {designErrors} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import {DesignSource} from '../services/design-source.js'
import {CORPUS_PAGES, loadDesignTree, readFomDocument} from './corpus.js'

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

export const corpusDesignSource: DesignSource = {
  read: (input) =>
    'pasted' in input
      ? Effect.try({
          try: () => readFomDocument(input.pasted),
          catch: (cause) => designErrors.UNPARSED({file: 'the pasted design', detail: readDetail(cause)}),
        })
      : readFile(input.ref.file),
}

export const corpusDesignSourceLayer = Layer.succeed(DesignSource)(corpusDesignSource)
