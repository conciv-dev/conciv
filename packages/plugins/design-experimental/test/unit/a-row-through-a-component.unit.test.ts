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
  unaddressedFoms,
} from '../../src/identity/stamp-machine.js'

describe('a row through a component', () => {
  const ROWS: readonly string[] = ['Branding', 'Digital', 'Story']

  const FRAME = {file: 'OeGlUQ32uOTCQS1uxqMzTL', node: '2652:2628'}

  const LIST_SITE = 'blog.tsx:8:5'

  const CALL_SITE = 'blog.tsx:10:9'

  const POST_SITE = 'blog.tsx:2:3'

  const WORD_SITE = 'blog.tsx:3:5'

  const SCORED = 0.99

  const FORWARDED = `export const Post = ({title, ...rest}) => (
  <article {...rest}>
    <h2>{title}</h2>
  </article>
)

export const Blog = ({posts}) => (
  <div>
    {posts.map((post) => (
      <Post key={post.title} {...post} />
    ))}
  </div>
)
`

  const WRAPPED = FORWARDED.replace('{...rest}', '{...withDefaults(rest)}')

  const KEYS: readonly string[] = ['postKey', 'wordKey', 'listKey', 'callKey']

  const SITES: readonly string[] = [POST_SITE, WORD_SITE, LIST_SITE, CALL_SITE]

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

  const served = (input: {readonly forwards: boolean}): HTMLElement => {
    const root = tagged({tag: 'div', key: 'listKey', site: LIST_SITE})
    for (const row of ROWS) {
      const made = tagged({
        tag: 'article',
        key: 'postKey',
        site: POST_SITE,
        list: input.forwards ? row : undefined,
      })
      made.append(tagged({tag: 'h2', key: 'wordKey', site: WORD_SITE, words: row}))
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

  const settled = (input: {readonly forwards: boolean}) => {
    const read = readStamps({root: served(input)})
    const pairs = read.stamps.map((stamp, index) => solved({design: `2652:${String(index)}`, node: stamp.node}))
    return {
      read,
      mapping: reviveMapping({
        edges: [...pairs, ...stampEdges(read.stamps)],
        standings: pairs.map(standing),
        revision: 'a-row-through-a-component',
        fingerprints: null,
      }),
    }
  }

  const stampAll = (code: string, foms: ReturnType<typeof fomsByOpening>) => {
    const {program} = parseSync('blog.tsx', code, {sourceType: 'module', lang: 'tsx'})
    const nodes = parseOpenings(program)
    const rows = rowReads({program, nodes, code})
    const stamps = nodes.map((node, index) => {
      const key = KEYS[index] ?? ''
      return {
        at: insertAt(node),
        key: stampKey(node, key),
        site: SITES[index] ?? WORD_SITE,
        list: listReading(node, code),
        fom: stampFom({node, row: rows[index] ?? null, planned: foms.get(key) ?? null}),
      }
    })
    return {rows, stamps, written: stampedCode(code, stamps)}
  }

  const FORWARD_READ = '(rest)["data-conciv-list"]'

  it('reads the row of an element a component renders out of the props the call site forwarded, writes one id per row on that root and on every opening under it, and says so when the plan holds rows the forward it cannot read would have named', () => {
    const forwards = settled({forwards: true})

    expect(
      forwards.read.stamps.map((stamp) => stamp.node),
      'the row the call site wrote reaches the component root through the props it spreads, so the page tells the rows apart under the root the component renders',
    ).toEqual(['/listKey', ...ROWS.flatMap((row) => [`/listKey/postKey@${row}`, `/listKey/postKey@${row}/wordKey`])])

    const plan = planFoms([forwards.mapping])

    expect(
      [...plan.planned.keys()],
      'the plan names one id per row for the component root and for the opening inside it, in the one address a row has already',
    ).toEqual(['listKey', ...ROWS.flatMap((row) => [`postKey@${row}`, `wordKey@${row}`])])

    expect(plan.refused, 'a row a component renders is no longer refused as told apart by order').toEqual([])

    const open = stampAll(FORWARDED, fomsByOpening([forwards.mapping]))

    expect(
      open.rows,
      'the root reads its row out of the object it spreads, every opening under it inherits that read, and the call site keeps the key the author wrote',
    ).toEqual([FORWARD_READ, FORWARD_READ, null, 'post.title'])

    expect(
      open.written,
      'the component root carries one id per row, read back by the row the call site forwarded to it',
    ).toContain(
      `<article {...rest} data-conciv-key="postKey" data-conciv-site="${POST_SITE}" data-conciv-fom={({"Branding":"2652:1","Digital":"2652:3","Story":"2652:5"})[\`\${${FORWARD_READ}}\`]}>`,
    )

    expect(
      open.written,
      'an opening inside the row a component renders carries its own id per row, by the same read',
    ).toContain(
      `<h2 data-conciv-key="wordKey" data-conciv-site="${WORD_SITE}" data-conciv-fom={({"Branding":"2652:2","Digital":"2652:4","Story":"2652:6"})[\`\${${FORWARD_READ}}\`]}>`,
    )

    expect(
      parseSync('blog.tsx', open.written, {sourceType: 'module', lang: 'tsx'}).errors,
      'what it wrote is the module it serves, so it parses',
    ).toEqual([])

    expect(unaddressedFoms(open.stamps), 'nothing the plan named is left unwritten').toEqual([])

    expect(
      readDeclared({
        claims: [],
        frames: [{design: FRAME, tree: null, mapping: forwards.mapping, planned: plan.planned, refused: plan.refused}],
        stamps: forwards.read.stamps,
      }),
      'the rows the plan names are rows the page carries, so none is reported as an id a component swallowed',
    ).toEqual([])

    const shut = stampAll(WRAPPED, fomsByOpening([forwards.mapping]))

    expect(
      shut.rows.slice(0, 2),
      'a forward whose object the pass cannot read plainly gives the openings under it no row to read',
    ).toEqual([null, null])

    expect(
      unaddressedFoms(shut.stamps),
      'the plan holding rows no opening can write is counted and placed rather than passed over',
    ).toEqual([
      {site: POST_SITE, rows: ROWS.length},
      {site: WORD_SITE, rows: ROWS.length},
    ])

    const dropped = settled({forwards: false})

    expect(
      [...new Set(planFoms([dropped.mapping]).refused.map((refusal) => refusal.failed))],
      'a component that passes none of its props on still renders rows the page can only number',
    ).toEqual(['rows-by-order'])
  })
})
