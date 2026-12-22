import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {SessionId} from '@conciv/protocol/schema/session-id'
import type {KeyedFile} from '../../src/model/opening.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {settleTarget, SOURCE_DOOR, STYLE_DOOR} from '../../src/pairing/settle.js'
import {GET_DEADLINE, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {Measurer} from '../../src/services/measurer.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import type {DesignRef} from '../../src/tools/schemas.js'
import {corpusMeasurer, CORPUS_TAB} from '../utils/corpus/measurer.js'
import {corpusSettleServices} from '../utils/corpus-settle.js'

describe('every edge kind the pipeline declares is produced by a run and answered for by the store', () => {
  const PROJECT = '/repo'

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:1'}

  const FILE = 'src/app/page.tsx'

  const SITE = `${FILE}:12:3`

  const OPENING = 'socials-opening'

  const NAMED = 'SOCIALS'

  const RENDERED = '1'

  const stamps: readonly PageStamp[] = [
    {node: RENDERED, key: OPENING, site: SITE, list: null, tag: 'section', parent: null},
  ]

  const authored: KeyedFile = {
    file: FILE,
    openings: {0: {key: OPENING, tag: 'Socials', text: '', props: [], source: null}},
  }

  const settleWith = (input: {readonly directory: string; readonly openings: KeyedFile | null}) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* MappingStore
        if (input.openings !== null) yield* store.keep({file: FILE, keyed: input.openings})
        const settled = yield* settleTarget({
          session: SessionId.make('ses_corpus'),
          design: DESIGN,
          document: null,
          page: {route: ROUTE, tab: CORPUS_TAB},
          region: null,
          widths: PAGE_WIDTHS,
          boundaries: [],
          deadline: GET_DEADLINE,
        })
        const painted = yield* store.edgesWhere({route: ROUTE, design: DESIGN, where: 'kind == "dom-cssom"'})
        const defined = yield* store.edgesWhere({route: ROUTE, design: DESIGN, where: 'kind == "fom-src"'})
        return {
          settled,
          painted: painted.results.filter((row) => row.rightKey !== null),
          defined: defined.results.filter((row) => row.rightKey !== null),
        }
      }).pipe(
        Effect.provideService(Measurer, {
          read: (read) =>
            Effect.map(corpusMeasurer.read(read), (reading) => ({
              ...reading,
              value: reading.value.map((one) => ({...one, stamps})),
            })),
        }),
        Effect.provide(corpusSettleServices({project: PROJECT, directory: input.directory})),
        Effect.scoped,
        Effect.orDie,
      ),
    )

  it('attributes every page element to the styles that painted it, names the design node the source opening renders, keeps both kinds in the store, and loses the source edge once no opening names that component', async () => {
    const run = await settleWith({directory: tempDir('design-edges-'), openings: authored})

    expect(run.settled.paired).toBe(true)

    const page = run.settled.page
    const styles = run.settled.cssom
    const shared =
      page === null || styles === null ? [] : Object.keys(page.byKey).filter((key) => styles.byKey[key] !== undefined)

    expect(shared.length).toBeGreaterThan(0)
    expect(run.painted).toHaveLength(shared.length)
    expect([...new Set(run.painted.map((row) => row.reason))]).toEqual(['cascade'])
    expect(run.painted.filter((row) => row.leftKey !== row.rightKey)).toEqual([])

    const design = run.settled.design
    const socials = Object.entries(design?.byKey ?? {}).find(([, node]) => node.name === NAMED)?.[0] ?? 'none'

    expect(run.defined.map((row) => `${row.leftKey} -> ${row.rightKey}`)).toEqual([`${socials} -> ${SITE}`])
    expect(run.defined.map((row) => row.reason)).toEqual(['vote'])

    const unopened = await settleWith({directory: tempDir('design-edges-unopened-'), openings: null})

    expect(unopened.painted).toHaveLength(shared.length)
    expect(unopened.defined).toEqual([])
    expect(run.settled.unreached.map((door) => door.door)).not.toContain(STYLE_DOOR)
    expect(unopened.settled.unreached.map((door) => door.door)).not.toContain(SOURCE_DOOR)
  })
})
