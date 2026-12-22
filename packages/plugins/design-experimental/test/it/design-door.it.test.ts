import {join} from 'node:path'
import {SessionId} from '@conciv/protocol/schema/session-id'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Result} from 'effect'
import {describe, expect, it} from 'vitest'
import {CORPUS_TAB} from '../utils/corpus/measurer.js'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {designErrors} from '../../src/errors/errors.js'
import type {FigmaApi} from '../../src/figma/figma-api.js'
import {DESIGN_SOURCE_DOOR} from '../../src/model/tree.js'
import {settleTarget} from '../../src/pairing/settle.js'
import {PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {DesignSource} from '../../src/services/design-source.js'
import {readDesignThroughStore, VERSION_DOOR} from '../../src/store/design-cache.js'
import {StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import {readDesignRefs} from '../../src/tools/design-link.js'
import {GetInputSchema} from '../../src/tools/schemas.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'
import {designToolsFor} from '../utils/grade/through-tools.js'

describe('a design door that never answers', () => {
  const PROJECT = '/repo'

  const PAGE = {route: '/chal1-figma3', tab: CORPUS_TAB}

  const DESIGN = {file: 'figma3-tagged-nodes', node: '0:1'}

  const BUDGET = {ms: 10_500}

  const silent: DesignSource = {read: () => Effect.never, shoot: () => Effect.never}

  it('is abandoned while the call still has the budget to measure the page, and the answer names the door it gave up on', async () => {
    const settled = await Effect.runPromise(
      settleTarget({
        session: SessionId.make('ses_corpus'),
        designs: [DESIGN],
        document: null,
        page: PAGE,
        region: null,
        widths: PAGE_WIDTHS,
        boundaries: [],
        deadline: BUDGET,
      }).pipe(
        Effect.provideService(DesignSource, silent),
        Effect.provide(corpusSettleServices({project: PROJECT, directory: tempDir('design-door-')})),
        Effect.scoped,
        Effect.orDie,
      ),
    )

    expect(settled.design).toBeNull()
    expect(settled.unreached).toMatchObject([{door: DESIGN_SOURCE_DOOR, reason: expect.stringContaining('deadline')}])
    expect(settled.page?.root.box.w).toBeGreaterThan(0)
    expect(settled.complete).toBe(false)
  })
})

describe('a design the store already holds, on a token the Figma API has rate limited', () => {
  const DESIGN = {file: 'FILE', node: '1:2'}

  const ONE_READ = 1

  const RENDER = 'r1'

  const DOCUMENT = {
    nodes: {
      '1:2': {
        document: {
          id: '1:2',
          name: 'Card',
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 100, height: 50},
          children: [],
        },
      },
    },
  }

  const rateLimited = () =>
    designErrors.SOURCE_UNREACHABLE({ref: `${DESIGN.file}/${DESIGN.node}: Figma answered 429: Too Many Requests`})

  const metered = (): FigmaApi => {
    const spent = {nodes: 0}
    return {
      version: () => Effect.fail(rateLimited()),
      image: () => Effect.fail(rateLimited()),
      nodes: () =>
        Effect.suspend(() => {
          spent.nodes += ONE_READ
          return spent.nodes > ONE_READ
            ? Effect.fail(rateLimited())
            : Effect.succeed({document: DOCUMENT, render: RENDER})
        }),
    }
  }

  it('is served from the store instead of refused a second time, and the answer says it was served without a version check', async () => {
    const api = metered()
    const served = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* StoreDb
        const first = yield* readDesignThroughStore({api, db, ref: DESIGN})
        const again = yield* readDesignThroughStore({api, db, ref: DESIGN})
        return {first, again}
      }).pipe(
        Effect.provide(storeDbLayer(join(tempDir('design-metered-'), 'store'))),
        Effect.provide(NodeFileSystem.layer),
        Effect.scoped,
        Effect.orDie,
      ),
    )

    expect(served.first.document.nodes['1:2']?.document.name).toBe('Card')
    expect(served.again.document.nodes['1:2']?.document.name).toBe('Card')
    expect(served.again.unreached).toMatchObject([
      {door: VERSION_DOOR, reason: expect.stringContaining('without a version check')},
    ])
  })
})

describe('a design that is a file key, and a design that is a link naming no node', () => {
  const ONE_QUOTE = 1

  const FRAME_LINK = 'https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/playground?node-id=2547-18348'

  const QUOTED_LINK = `"${FRAME_LINK}"`

  const NODELESS_LINK = 'https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/playground'

  const CORPUS_KEY = 'figma3-tagged-nodes'

  const ANY_PAGE = {tab: CORPUS_TAB, route: '/pricing-01'}

  it('refuses the link by name instead of reading the whole document, and still reads a file key as the design the store holds', async () => {
    const refused = await Effect.runPromise(
      Effect.gen(function* ask() {
        const {caller, get} = yield* designToolsFor({directory: tempDir('design-unlinked-')})
        return yield* Effect.result(
          get.execute(
            GetInputSchema.parse({design: QUOTED_LINK, page: ANY_PAGE, region: null, document: null}),
            caller,
          ),
        )
      }).pipe(Effect.scoped),
    )

    expect(Result.isFailure(refused), 'a link no node can be read from is refused rather than answered').toBe(true)
    expect(
      Result.isFailure(refused) ? refused.failure.message : null,
      'the refusal names the design it was handed, so a caller sees the quotes it passed rather than the word undefined',
    ).toBe(`the design ${QUOTED_LINK} is a link no Figma node can be read from`)

    expect(
      readDesignRefs([QUOTED_LINK, NODELESS_LINK]),
      'a link with its node-id quoted away and a link that carries no node-id are both links no node can be read from',
    ).toEqual({refs: [], unlinked: [QUOTED_LINK, NODELESS_LINK]})

    expect(
      readDesignRefs(FRAME_LINK),
      'the same link unquoted reads the file and the node the caller meant, so the refusal is about the link and not about the frame',
    ).toEqual({refs: [{file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2547:18348'}], unlinked: []})

    expect(
      readDesignRefs(CORPUS_KEY),
      'a file key is not a link and names a design the store already holds, so it reads as that design at its document root and is never refused',
    ).toEqual({refs: [{file: CORPUS_KEY, node: '0:0'}], unlinked: []})

    expect(
      QUOTED_LINK.slice(ONE_QUOTE, -ONE_QUOTE),
      'the quoted link this case refuses is the frame link with quotes around it and nothing else',
    ).toBe(FRAME_LINK)
  })
})
