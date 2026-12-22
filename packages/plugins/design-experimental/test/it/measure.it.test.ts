import {SessionId} from '@conciv/protocol/schema/session-id'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {CORPUS_TAB} from '../utils/corpus/measurer.js'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {settleTarget} from '../../src/pairing/settle.js'
import {GET_DEADLINE, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'

describe('a page the width the design states cannot be served at', () => {
  const PROJECT = '/repo'

  const PAGE = {route: '/chal1-figma3', tab: CORPUS_TAB}

  const DESIGN = {file: 'figma3-tagged-nodes', node: '0:1'}

  const PHONE = 390

  const RECORDED_AT = 1440

  const DOCUMENT = {
    nodes: [{id: '0:1', type: 'FRAME', name: 'Phone', within: null, box: {x: 0, y: 0, w: PHONE, h: 844}}],
  }

  it('names the width it could not serve and why, measures the page at the width it holds instead, and leaves nothing pending to call again for', async () => {
    const settled = await Effect.runPromise(
      settleTarget({
        session: SessionId.make('ses_corpus'),
        designs: [DESIGN],
        document: DOCUMENT,
        page: PAGE,
        region: null,
        widths: PAGE_WIDTHS,
        boundaries: [],
        deadline: GET_DEADLINE,
      }).pipe(
        Effect.provide(corpusSettleServices({project: PROJECT, directory: tempDir('design-unserved-')})),
        Effect.scoped,
        Effect.orDie,
      ),
    )

    expect(settled.unserved).toMatchObject([
      {width: PHONE, instead: RECORDED_AT, reason: expect.stringContaining('recording of this page')},
    ])
    expect(settled.pending).toEqual([])
    expect(settled.complete).toBe(false)
    expect(settled.page?.root.box.w).toBe(RECORDED_AT)
  })
})
