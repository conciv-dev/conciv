// @vitest-environment happy-dom
import {Effect} from 'effect'
import {framed} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import {composedPairing} from '../utils/pairing.js'
import type {Box} from '../../src/model/geometry.js'
import {readDom} from '../../src/page/dom-reader.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a design node whose text the page paints through an attribute', () => {
  const SHELL = '/'

  const ICON = '/0'

  const WRAPPER = '/1'

  const FIELD = '/1/0'

  const VALUED = '/0'

  const SAYS = 'Search'

  const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

  const SHELL_BOX: Box = {x: 40, y: 60, w: 220, h: 36}

  const ICON_BOX: Box = {x: 52, y: 70, w: 16, h: 16}

  const FIELD_BOX: Box = {x: 76, y: 68, w: 172, h: 20}

  const STATED: Readonly<Record<string, Box>> = {
    [SHELL]: SHELL_BOX,
    [ICON]: ICON_BOX,
    [WRAPPER]: FIELD_BOX,
    [FIELD]: FIELD_BOX,
  }

  const WHAT_AN_EMPTY_FIELD_PAINTS =
    'the design states a text node and the page paints those pixels through a placeholder, so a reader that collects text nodes alone calls a search field nobody can type into text the page never built'

  const WHAT_A_VALUE_PAINTS =
    'a field that states a value paints the value and not its placeholder, so the placeholder is not the text painted there'

  const EVERY_NODE_ABOVE_IT =
    'the wrapper measures the design exactly and every frame above it holds the field, so a text the page paints through an attribute leaves all of them seated'

  const searchField = (): HTMLInputElement => {
    const field = document.createElement('input')
    field.type = 'search'
    field.setAttribute('aria-label', 'Search projects')
    field.setAttribute('placeholder', SAYS)
    return field
  }

  const onThePage = <A>(read: (opened: {readonly shell: HTMLElement; readonly valued: HTMLElement}) => A): A => {
    const mark = document.createElementNS(SVG_NAMESPACE, 'svg')
    mark.setAttribute('viewBox', '0 0 16 16')
    mark.setAttribute('aria-hidden', 'true')
    const holds = document.createElement('div')
    holds.append(searchField())
    const shell = document.createElement('div')
    shell.append(mark, holds)
    const typed = searchField()
    typed.setAttribute('value', 'Ada')
    const valued = document.createElement('div')
    valued.append(typed)
    document.body.replaceChildren(shell, valued)
    try {
      return read({shell, valued})
    } finally {
      document.body.replaceChildren()
    }
  }

  const placedAsStated = (read: Tree<DomNode>): Tree<DomNode> => {
    const byKey: Record<string, DomNode> = {}
    const place = (node: DomNode): DomNode => {
      const box = STATED[node.key]
      if (box === undefined) throw new Error(`this page states no box for ${node.key}`)
      const placed: DomNode = {...node, box, children: node.children.map(place)}
      byKey[node.key] = placed
      return placed
    }
    return {root: place(read.root), byKey}
  }

  const designed = (): Tree<FomNode> => {
    const root = framed({
      key: 'shell',
      kind: 'instance',
      box: SHELL_BOX,
      text: null,
      children: [
        framed({key: 'icon', kind: 'vector', box: ICON_BOX, text: null, children: []}),
        framed({
          key: 'wrapper',
          kind: 'frame',
          box: FIELD_BOX,
          text: null,
          children: [framed({key: 'label', kind: 'text', box: FIELD_BOX, text: SAYS, children: []})],
        }),
      ],
    })
    const byKey: Record<string, FomNode> = {}
    const walk = (node: FomNode) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(root)
    return {root, byKey}
  }

  it('is read as text where it stands, takes the element that paints it, and leaves every node above it a seat of its own', async () => {
    const read = onThePage(({shell, valued}) => ({
      shell: readDom({root: shell}),
      valued: readDom({root: valued}),
    }))

    expect(read.shell.byKey[FIELD]?.text, WHAT_AN_EMPTY_FIELD_PAINTS).toBe(SAYS)
    expect(read.shell.byKey[WRAPPER]?.rendered).toBe(SAYS)
    expect(read.shell.byKey[SHELL]?.rendered).toBe(SAYS)
    expect(read.valued.byKey[VALUED]?.text, WHAT_A_VALUE_PAINTS).toBeNull()

    const solved = await Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: designed(),
          right: placedAsStated(read.shell),
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: composed.pairing,
          deadline: {ms: 60_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: '1',
        })
      }),
    )
    const seats = new Map<string, string>()
    for (const edge of solved.value.edges) if (!seats.has(edge.left.key)) seats.set(edge.left.key, edge.right.key)

    expect([...seats].toSorted(), EVERY_NODE_ABOVE_IT).toEqual([
      ['icon', ICON],
      ['label', FIELD],
      ['shell', SHELL],
      ['wrapper', WRAPPER],
    ])
  })
})
