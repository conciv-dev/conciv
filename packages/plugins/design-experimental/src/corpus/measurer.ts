import {Effect, Layer, Option} from 'effect'
import {designErrors} from '../errors/errors.js'
import type {CssomNode, DomNode, Measured} from '../model/nodes.js'
import type {Answer, Tree} from '../model/tree.js'
import {Measurer} from '../services/measurer.js'
import type {PageRef} from '../tools/schemas.js'
import {CORPUS_PAGES, loadPageTree} from './corpus.js'

const UNMEASURED = 0

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

export const readCorpusPage = (page: PageRef): string | null => {
  const route = page.route.replace(/^\/+/, '')
  return CORPUS_PAGES.some((entry) => entry.page === route) ? route : null
}

const undeclared = (dom: Tree<DomNode>): Tree<CssomNode> => ({
  root: {key: dom.root.key, fingerprint: null, declarations: [], properties: {}, container: null},
  byKey: {},
})

export const corpusMeasurer: Measurer = {
  read: (input) =>
    Effect.gen(function* () {
      const page = readCorpusPage(input.page)
      if (page === null) return yield* Effect.fail(designErrors.PAGE_GONE({page: input.page.route}))
      const [width = UNMEASURED] = input.widths
      const read = yield* Effect.tryPromise({
        try: () => loadPageTree(page),
        catch: (cause) => designErrors.PAGE_GONE({page: `${input.page.route}: ${readDetail(cause)}`}),
      }).pipe(Effect.timeoutOption(input.deadline.ms))
      return Option.match(read, {
        onNone: (): Answer<readonly Measured[]> => ({value: [], complete: false, pending: []}),
        onSome: (dom) => ({
          value: [{width, dom, cssom: undeclared(dom), stamps: []}],
          complete: input.widths.length <= 1,
          pending: [],
        }),
      })
    }),
}

export const corpusMeasurerLayer = Layer.succeed(Measurer)(corpusMeasurer)
