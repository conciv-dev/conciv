import {parseSync} from 'oxc-parser'
import {describe, expect, it} from 'vitest'
import {
  insertAt,
  listReading,
  parseOpenings,
  rowReads,
  stampable,
  stampedCode,
  stampFom,
  stampKey,
} from '../../src/identity/stamp-machine.js'

describe('a key a person writes as a template literal', () => {
  const FILE = 'stats.tsx'

  const READ = '`${stat.value}-rule`'

  const ROWS: ReadonlyMap<string, string> = new Map([
    ['15-rule', '3678:201'],
    ['12-rule', '3678:202'],
  ])

  const AUTHORED = `export const Stats = ({stats}) => (
  <div>
    {stats.flatMap((stat, index) => [
      index > 0 ? <div key={\`\${stat.value}-rule\`}><span>{stat.unit}</span></div> : null,
      <b key={\`\${stat.label.toUpperCase()}-made\`}>{stat.value}</b>,
    ])}
  </div>
)
`

  const RULE = 1

  it('reads a template of plain reads as the row it keys, carries that row to the openings inside it, and writes a module that parses', () => {
    const {program} = parseSync(FILE, AUTHORED, {sourceType: 'module', lang: 'tsx'})
    const nodes = parseOpenings(program)
    const rows = rowReads({program, nodes, code: AUTHORED})

    expect(
      nodes.map((node) => listReading(node, AUTHORED)),
      'a template literal of plain reads is a row a person can write, and one holding a call still repeats work',
    ).toEqual([
      {kind: 'none'},
      {kind: 'repeatable', written: `{${READ}}`, read: READ},
      {kind: 'none'},
      {kind: 'declined', why: 'repeats-work'},
    ])

    expect(rows, 'the row the template keys is the row of every opening inside it').toEqual([null, READ, READ, null])

    const stamps = nodes.flatMap((node, index) =>
      stampable(node)
        ? [
            {
              at: insertAt(node),
              key: stampKey(node, `k${String(index)}`),
              site: `${FILE}:${String(index)}:1`,
              list: listReading(node, AUTHORED),
              fom: stampFom({
                node,
                row: rows[index] ?? null,
                planned: index === RULE ? {alone: null, rows: ROWS} : null,
              }),
            },
          ]
        : [],
    )
    const written = stampedCode(AUTHORED, stamps)

    expect(
      written,
      'the page reads the row back by the key the author wrote, and the id of the row is looked up by that same read',
    ).toContain(
      'data-conciv-list={`${stat.value}-rule`} data-conciv-fom={({"15-rule":"3678:201","12-rule":"3678:202"})[`${`${stat.value}-rule`}`]}',
    )

    expect(
      parseSync(FILE, written, {sourceType: 'module', lang: 'tsx'}).errors,
      'a template inside the template it is read by is still the module it serves, so it parses',
    ).toEqual([])
  })
})
