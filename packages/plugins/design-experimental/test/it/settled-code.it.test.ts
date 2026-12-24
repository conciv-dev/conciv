import {eq} from 'drizzle-orm'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {GET_DEADLINE, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {settleTarget} from '../../src/pairing/settle.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {StoreDb} from '../../src/store/mapping-store.js'
import {runs} from '../../src/store/store-schema.js'
import {CORPUS_TAB} from '../utils/corpus/measurer.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'

describe('a pairing is served back only where the code that settled it is the code running', () => {
  const PROJECT = '/repo'

  const PAGE = {route: '/chal1-figma3', tab: CORPUS_TAB}

  const DESIGN = {file: 'figma3-tagged-nodes', node: '0:1'}

  const ANOTHER_RELEASE = 'a release of this plugin that this call does not run'

  const FIRST_RUN = 1

  const settle = () =>
    settleTarget({
      session: SessionId.make('ses_corpus'),
      designs: [DESIGN],
      document: null,
      page: PAGE,
      region: null,
      widths: PAGE_WIDTHS,
      boundaries: [],
      deadline: GET_DEADLINE,
    })

  it('settles again rather than serving back a pairing another version of this plugin settled, and names the two versions', async () => {
    const read = await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* MappingStore
        const db = yield* StoreDb
        const first = yield* settle()
        const vouchedForItself = yield* store.vouches({revision: first.value.revision})
        yield* db.update(runs).set({codeVersion: ANOTHER_RELEASE}).where(eq(runs.id, FIRST_RUN))
        const vouched = yield* store.vouches({revision: first.value.revision})
        const again = yield* settle()
        return {
          first: first.value.revision,
          itself: vouchedForItself.state,
          vouched,
          paired: again.paired,
          revision: again.value.revision,
        }
      }).pipe(
        Effect.provide(corpusSettleServices({project: PROJECT, directory: tempDir('design-settled-code-')})),
        Effect.scoped,
        Effect.orDie,
      ),
    )

    expect(read.first).toBe('1')
    expect(
      read.itself,
      'a pairing the code running settled itself is never refused, whether or not the working copy it ran from can vouch for it',
    ).not.toBe('moved')
    expect(read.vouched.state).toBe('moved')
    expect(read.vouched.state === 'moved' ? read.vouched.why : []).toEqual([
      `the pairing at revision 1 was settled by version ${ANOTHER_RELEASE} of this plugin and this call runs version 0.0.0`,
    ])
    expect(
      read.paired,
      'the page and the design have not moved, so only the code that settled the stored pairing sends this call back to pairing',
    ).toBe(true)
    expect(read.revision, 'and the answer it serves is a pairing of its own rather than the stored one').toBe('2')
  })
})
