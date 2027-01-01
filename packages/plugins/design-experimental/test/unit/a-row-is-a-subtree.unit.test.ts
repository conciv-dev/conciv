// @vitest-environment happy-dom
import {parseSync} from 'oxc-parser'
import {describe, expect, it} from 'vitest'
import type {Edge} from '../../src/model/edge.js'
import {stampEdges} from '../../src/identity/trees.js'
import {readDeclared} from '../../src/tools/declared.js'
import {readStamps} from '../../src/page/stamp-reader.js'
import {fomsByOpening, planFoms} from '../../src/identity/fom-sites.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import {
  insertAt,
  listReading,
  parseOpenings,
  rowReads,
  stampedCode,
  stampFom,
  stampKey,
} from '../../src/identity/stamp-machine.js'

describe('a row is a subtree, not one element', () => {
  const ROWS: readonly string[] = ['Branding', 'Digital', 'Story']

  const FRAME = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2652:2628'}

  const LIST_SITE = 'about-us.tsx:47:17'

  const ROW_SITE = 'about-us.tsx:48:19'

  const ICON_SITE = 'about-us.tsx:49:21'

  const WORD_SITE = 'about-us.tsx:50:21'

  const SCORED = 0.99

  const AUTHORED = `export const Disciplines = ({rows}) => (
  <div>
    {rows.map(({label, Icon}) => (
      <div key={label}>
        <Icon />
        <span>{label}</span>
      </div>
    ))}
  </div>
)
`

  const tagged = (input: {
    readonly tag: string
    readonly key: string
    readonly site: string
    readonly list?: string
    readonly words?: string
  }): HTMLElement => {
    const made = document.createElement(input.tag)
    made.setAttribute('data-conciv-key', input.key)
    made.setAttribute('data-conciv-site', input.site)
    if (input.list !== undefined) made.setAttribute('data-conciv-list', input.list)
    if (input.words !== undefined) made.textContent = input.words
    return made
  }

  const served = (input: {readonly keyed: boolean}): HTMLElement => {
    const root = tagged({tag: 'div', key: 'listKey', site: LIST_SITE})
    for (const row of ROWS) {
      const made = tagged({
        tag: 'div',
        key: 'rowKey',
        site: ROW_SITE,
        list: input.keyed ? row : undefined,
      })
      made.append(tagged({tag: 'svg', key: 'iconKey', site: ICON_SITE}))
      made.append(tagged({tag: 'span', key: 'wordKey', site: WORD_SITE, words: row}))
      root.append(made)
    }
    return root
  }

  const solved = (input: {readonly design: string; readonly node: string}): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: input.design},
    right: {model: 'dom', key: input.node},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: SCORED,
    margin: 0.7,
    moved: null,
  })

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: 2},
  })

  const settled = (input: {readonly keyed: boolean}) => {
    const read = readStamps({root: served({keyed: input.keyed})})
    const pairs = read.stamps.map((stamp, index) => solved({design: `2652:${String(index)}`, node: stamp.node}))
    return {
      read,
      mapping: reviveMapping({
        edges: [...pairs, ...stampEdges(read.stamps)],
        standings: pairs.map(standing),
        revision: 'a-row-is-a-subtree',
        fingerprints: null,
      }),
    }
  }

  const rowNode = (row: string): string => `/listKey/rowKey@${row}`

  it('keys every element of a row by the row its nearest keyed ancestor names, plans an id for each of them, writes it read back by the key the author wrote, and refuses the rows a component renders as told apart by order alone', () => {
    const keyed = settled({keyed: true})

    expect(
      keyed.read.stamps.map((stamp) => stamp.node),
      'a descendant of a keyed row already carries that row in its own key, under the element the page keyed',
    ).toEqual([
      '/listKey',
      ...ROWS.flatMap((row) => [rowNode(row), `${rowNode(row)}/iconKey`, `${rowNode(row)}/wordKey`]),
    ])

    const plan = planFoms([keyed.mapping])

    expect(
      [...plan.planned.keys()],
      'the plan names one id per row for the row itself and for every opening inside it, each keyed by the row it belongs to',
    ).toEqual(['listKey', ...ROWS.flatMap((row) => [`rowKey@${row}`, `iconKey@${row}`, `wordKey@${row}`])])

    expect(plan.refused, 'nothing inside a keyed row is refused as a shared place any more').toEqual([])

    const {program} = parseSync('about-us.tsx', AUTHORED, {sourceType: 'module', lang: 'tsx'})
    const nodes = parseOpenings(program)
    const rows = rowReads({program, nodes, code: AUTHORED})

    expect(
      rows,
      'an opening inside a keyed row reads the row back by the key expression the author wrote on the row, and one outside any row reads nothing',
    ).toEqual([null, 'label', 'label', 'label'])

    const foms = fomsByOpening([keyed.mapping])
    const keys: readonly string[] = ['listKey', 'rowKey', 'iconKey', 'wordKey']
    const sites: readonly string[] = [LIST_SITE, ROW_SITE, ICON_SITE, WORD_SITE]
    const written = stampedCode(
      AUTHORED,
      nodes.map((node, index) => {
        const key = keys[index] ?? ''
        return {
          at: insertAt(node),
          key: stampKey(node, key),
          site: sites[index] ?? ICON_SITE,
          list: listReading(node, AUTHORED),
          fom: stampFom({node, row: rows[index] ?? null, planned: foms.get(key) ?? null}),
        }
      }),
    )

    expect(
      written,
      'the opening inside the row carries one id per row, read back by the row key rather than by a key of its own, and carries no list of its own',
    ).toContain(
      `<Icon data-conciv-key="iconKey" data-conciv-site="${ICON_SITE}" data-conciv-fom={({"Branding":"2652:2","Digital":"2652:5","Story":"2652:8"})[\`\${label}\`]} />`,
    )

    expect(
      parseSync('about-us.tsx', written, {sourceType: 'module', lang: 'tsx'}).errors,
      'what it wrote is the module it serves, so it parses',
    ).toEqual([])

    expect(
      readDeclared({
        claims: [],
        frames: [
          {
            design: FRAME,
            tree: null,
            mapping: keyed.mapping,
            planned: plan.planned,
            refused: plan.refused,
          },
        ],
        stamps: keyed.read.stamps,
      }),
      'a row inside a row is a row the page carries, so a plan naming one is not reported as an id a component swallowed',
    ).toEqual([])

    const ordinal = settled({keyed: false})

    expect(
      ordinal.read.stamps.map((stamp) => stamp.node).slice(1, 4),
      'a row whose own element carries no list is told apart from its siblings only by the order it appears in',
    ).toEqual(['/listKey/rowKey', '/listKey/rowKey/iconKey', '/listKey/rowKey/wordKey'])

    expect(
      [...new Set(planFoms([ordinal.mapping]).refused.map((refusal) => refusal.failed))],
      'a place whose rows the page numbered is refused as told apart by order, not as a shared place whose key it could not read',
    ).toEqual(['rows-by-order'])
  })
})
