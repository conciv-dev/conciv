import {describe, expect, it} from 'vitest'
import {freshlyRead} from '../../src/model/tree.js'
import {narrowedReadToAPage} from '../../src/tools/narrowed-read.js'
import {ENTRIES_OF_A_PAGE, GetOutputSchema, MOST_ENTRIES, readWidths} from '../../src/tools/schemas.js'

describe('a first read of a route', () => {
  it('answers the inventory of what the page owes, and pages it on every read after', () => {
    const FRAME = {file: 'figma3-tagged-nodes', node: '2547:18347'}
    const OWED = 52
    const THE_REGION_ITSELF = 0
    const ONE_UNIT = 1
    const readKey = (at: number) => `2594:${String(at)}`
    const accountedRows = (owed: number) =>
      Array.from({length: owed}, (_, at) => ({
        frame: FRAME,
        key: readKey(at),
        parent: at === THE_REGION_ITSELF ? null : readKey(THE_REGION_ITSELF),
        name: `Line ${String(at)}`,
        role: 'graphic',
        units: at === THE_REGION_ITSELF ? owed : ONE_UNIT,
        state: 'unmatched',
        identity: 'unmatched',
        at: [],
        covers: null,
      }))
    const answerOwing = (owed: number) =>
      GetOutputSchema.parse({
        design: FRAME,
        regions: [],
        unsent: [],
        unexpressible: [],
        intervals: [],
        places: [],
        accounted: accountedRows(owed),
        declared: [],
        unpaired: Array.from({length: owed}, (_, at) => ({model: 'fom', key: readKey(at), frame: FRAME})),
        overclaimed: [],
        ...readWidths([{width: 1440}], []),
        unanswered: [],
        pending: [],
        unreached: [],
        unread: [],
        served: [{...freshlyRead('the Figma REST API'), frame: FRAME}],
      })

    const owed = answerOwing(OWED)
    const first = narrowedReadToAPage({answer: owed, limit: null, firstRead: true})
    expect(
      first.accounted,
      'the inventory is the work list of a page nothing has been read of, and no query source answers it afterwards',
    ).toHaveLength(OWED)
    expect(
      first.unpaired,
      'the list a reader falls back to where the inventory comes back empty is carried on the same terms',
    ).toHaveLength(OWED)
    expect(first.unsent, 'nothing was cut, so no row says what it left out').toEqual([])

    const again = narrowedReadToAPage({answer: owed, limit: null, firstRead: false})
    expect(again.accounted, 'a later read answers the page of it the caller already holds the total of').toHaveLength(
      ENTRIES_OF_A_PAGE,
    )
    expect(again.unsent).toEqual([
      {field: 'accounted', held: ENTRIES_OF_A_PAGE, left: OWED - ENTRIES_OF_A_PAGE, reach: 'limit'},
      {field: 'unpaired', held: ENTRIES_OF_A_PAGE, left: OWED - ENTRIES_OF_A_PAGE, reach: 'limit'},
    ])

    const stated = narrowedReadToAPage({answer: owed, limit: ENTRIES_OF_A_PAGE, firstRead: true})
    expect(
      stated.accounted,
      'a limit the call states governs the inventory as it governs every other list',
    ).toHaveLength(ENTRIES_OF_A_PAGE)

    const beyond = narrowedReadToAPage({answer: answerOwing(MOST_ENTRIES + 2), limit: null, firstRead: true})
    expect(
      beyond.unsent.filter((row) => row.field === 'accounted'),
      'an inventory longer than the highest limit this call takes says so rather than promising a route to the rest',
    ).toEqual([{field: 'accounted', held: MOST_ENTRIES, left: 2, reach: 'unreachable'}])
  })
})
