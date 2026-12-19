import {describe} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import designExperimental from '../../src/plugin.js'
import {QueryOutputSchema} from '../../src/tools/design-query.js'
import {CheckOutputSchema, GetOutputSchema} from '../../src/tools/schemas.js'

describe('the agent reads a design region and the pairing stays put', () => {
  const PAGE = {tab: 'corpus', route: '/chal1-figma3'}

  const DESIGN = 'figma3-tagged-nodes'

  const WHOLE = {model: 'fom', key: '0:0'}

  const GET = {design: DESIGN, page: PAGE, region: null, document: null}

  const QUERY = {
    from: 'edges' as const,
    route: PAGE.route,
    where: null,
    grep: null,
    sort: null,
    limit: null,
    cursor: null,
    revision: null,
  }

  test('design_get pairs a corpus page, turns the pairing into hints, and the store holds its edges, a second call reads those rows back instead of pairing again and returns the same hints, design_check scores the region from them, and design_query selects by predicate', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({}, {plugins: [designExperimental]})

    const first = GetOutputSchema.parse(await engine.session.tool('design_get').call(GET))
    expect(first).toMatchObject({
      design: {file: DESIGN, node: '0:0'},
      regions: [{region: WHOLE}],
      complete: true,
      pending: [],
    })
    expect(first.hints.filter((hint) => hint.kind === 'flow').length).toBeGreaterThan(0)
    expect(first.hints.every((hint) => 'target' in hint && hint.target.model === 'dom')).toBe(true)
    expect(first.hints.some((hint) => hint.kind === 'escape' && hint.property === '--space')).toBe(false)
    expect(first.hints.filter((hint) => hint.kind === 'escape').every((hint) => hint.why !== '')).toBe(true)

    const stored = QueryOutputSchema.parse(await engine.session.tool('design_query').call(QUERY))
    expect(stored.total).toBeGreaterThan(0)
    expect(stored.results.map((row) => row.revision)).toEqual(stored.results.map(() => 1))

    const again = GetOutputSchema.parse(await engine.session.tool('design_get').call(GET))
    expect(again).toEqual(first)

    const repaired = QueryOutputSchema.parse(
      await engine.session.tool('design_query').call({...QUERY, where: 'revision > 1'}),
    )
    expect(repaired).toEqual({results: [], total: 0, next: null})

    const checked = CheckOutputSchema.parse(await engine.session.tool('design_check').call({region: WHOLE, page: PAGE}))
    expect(checked).toMatchObject({region: WHOLE, hints: [], honoured: [], complete: true})

    const matched = QueryOutputSchema.parse(
      await engine.session.tool('design_query').call({...QUERY, where: 'state == "matched"', limit: 5}),
    )
    expect(matched.total).toBeGreaterThan(0)
    expect(matched.results.map((row) => ('state' in row ? row.state : 'none'))).toEqual(
      matched.results.map(() => 'matched'),
    )

    const spaced = GetOutputSchema.parse(
      await engine.session.tool('design_get').call({
        design: 'figma5-tagged-nodes',
        page: {tab: 'corpus', route: '/tag2-figma5-2'},
        region: null,
        document: null,
      }),
    )
    const counted = spaced.hints.flatMap((hint) =>
      hint.kind === 'gap' ? [hint.amount] : hint.kind === 'pad' ? [hint.block, hint.inline] : [],
    )
    expect(spaced.hints.some((hint) => hint.kind === 'gap')).toBe(true)
    expect(spaced.hints.some((hint) => hint.kind === 'pad')).toBe(true)
    expect(counted.length).toBeGreaterThan(0)
    expect(counted.some((amount) => typeof amount !== 'string' && amount.as.startsWith('calc(var(--space)'))).toBe(true)
    const rawLength = /\d\s*(px|rem|pt|em)\b/
    expect(counted.every((amount) => typeof amount === 'string' || !rawLength.test(amount.as))).toBe(true)
    expect(spaced.hints.filter((hint) => hint.kind === 'escape' && hint.property === '--space')).toMatchObject([
      {px: 4, target: {model: 'dom'}},
    ])
  })
})
