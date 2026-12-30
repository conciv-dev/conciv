import {describe} from 'vitest'
import {test} from '@conciv/backend-test-utils'

describe('an agent asks a design what its nodes are drawn with', () => {
  const PLUGIN = '@conciv/plugin-design-experimental'
  const DESIGN_SOURCE = 'design.json'
  const DESIGN = 'https://www.figma.com/design/badge/Badge-390?node-id=1-8'
  const BADGE = '2682:15866'
  const ROWS_BEFORE_THE_BADGE = 6
  const EVERY_ROW = 10
  const THE_TOKEN_IS_PLAINLY_ANOTHER_COLOUR = 4.31

  type Painted = {
    readonly named: {
      readonly names: string
      readonly refused?: {readonly reads: string; readonly nearest: unknown; readonly rendered: unknown}
    }
  }

  type Row = {readonly key: string; readonly stroke: {readonly paints: readonly Painted[]} | null}

  type Stated = {readonly results: readonly Row[]; readonly total: number}

  const box = (y: number) => ({x: 0, y, width: 100, height: 20})

  const laid = (y: number) => ({absoluteBoundingBox: box(y), absoluteRenderBounds: box(y)})

  const plain = (at: number) => ({id: `1:${String(at)}`, name: `Row ${String(at)}`, type: 'FRAME', ...laid(at * 20)})

  const badge = {
    id: BADGE,
    name: 'Badge',
    type: 'FRAME',
    ...laid(120),
    strokes: [{type: 'SOLID', color: {r: 0.898, g: 0.906, b: 0.922, a: 1}}],
    strokeWeight: 1,
    strokeAlign: 'INSIDE',
  }

  const document = {
    id: '1:8',
    name: 'Badge / 390',
    type: 'FRAME',
    absoluteBoundingBox: {x: 0, y: 0, width: 390, height: 200},
    absoluteRenderBounds: {x: 0, y: 0, width: 390, height: 200},
    children: [...[1, 2, 3, 4, 5].map(plain), badge],
  }

  test('a stroke the design states and no token names is answered as a refusal that names the token it came nearest, rather than refused by the answer this call validates itself against', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: [[PLUGIN, {designSource: DESIGN_SOURCE}]]}, {})
    await engine.write('styles.css', ':root {\n  --border: #d4d4d8;\n}\n')
    await engine.write(DESIGN_SOURCE, JSON.stringify({nodes: {'1:8': {document}}}))

    const stated = (limit: number) =>
      engine.session.tool('design_query').call({from: 'stated', design: DESIGN, limit}) as Promise<Stated>

    const before = await stated(ROWS_BEFORE_THE_BADGE)

    expect(
      {rows: before.results.length, stroked: before.results.filter((row) => row.stroke !== null).length},
      'a page of rows that stops before the stroked node answers, which is what made the refusal look like a limit',
    ).toEqual({rows: ROWS_BEFORE_THE_BADGE, stroked: 0})

    const answered = await stated(EVERY_ROW)
    const stroked = answered.results.find((row) => row.key === BADGE)

    expect(
      stroked?.stroke?.paints[0]?.named,
      'the row the design states a stroke on is answered, and the colour no token names says which token it came nearest, how that token is written and how far off it is, so a caller is told what to write',
    ).toEqual({
      names: 'unnamed',
      refused: expect.objectContaining({
        reads: 'colour',
        states: '#e5e7eb',
        rendered: null,
        nearest: {
          token: '--border',
          authored: 'var(--border)',
          deltaE: expect.closeTo(THE_TOKEN_IS_PLAINLY_ANOTHER_COLOUR, 1),
        },
      }),
    })
  })
})
