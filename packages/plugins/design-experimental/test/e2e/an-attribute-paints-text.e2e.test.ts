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

  const STYLED = `
    .paints-text {position: absolute; left: 40px; top: 60px; width: 220px; height: 36px;}
    .paints-text .mark {position: absolute; left: 12px; top: 10px; width: 16px; height: 16px;}
    .paints-text .holds {position: absolute; left: 36px; top: 8px; width: 172px; height: 20px;}
    .paints-text .field {display: block; width: 172px; height: 20px; border: 0; padding: 0; font: 14px/20px sans-serif;}
  `

  const WHAT_AN_EMPTY_FIELD_PAINTS =
    'the design states a text node and the page paints those pixels through a placeholder, so a reader that collects text nodes alone calls a search field nobody can type into text the page never built'

  const WHAT_A_VALUE_PAINTS =
    'a field that states a value paints the value and not its placeholder, so the placeholder is not the text painted there'

  const EVERY_NODE_ABOVE_IT =
    'the wrapper measures the design exactly and every frame above it holds the field, so a text the page paints through an attribute leaves all of them seated'

  const searchField = (): HTMLInputElement => {
    const field = document.createElement('input')
    field.className = 'field'
    field.type = 'search'
    field.setAttribute('aria-label', 'Search projects')
    field.setAttribute('placeholder', SAYS)
    return field
  }

  const built = (): {
    readonly shell: HTMLElement
    readonly valued: HTMLElement
    readonly style: HTMLStyleElement
  } => {
    const style = document.createElement('style')
    style.textContent = STYLED
    const mark = document.createElementNS(SVG_NAMESPACE, 'svg')
    mark.setAttribute('class', 'mark')
    mark.setAttribute('viewBox', '0 0 16 16')
    mark.setAttribute('aria-hidden', 'true')
    const holds = document.createElement('div')
    holds.className = 'holds'
    holds.append(searchField())
    const shell = document.createElement('div')
    shell.className = 'paints-text'
    shell.append(mark, holds)
    const typed = searchField()
    typed.setAttribute('value', 'Ada')
    const valued = document.createElement('div')
    valued.append(typed)
    document.head.append(style)
    document.body.append(shell, valued)
    return {shell, valued, style}
  }

  const boxAt = (read: Tree<DomNode>, key: string): Box => {
    const node = read.byKey[key]
    if (node === undefined) throw new Error(`the page holds no element at ${key}`)
    return node.box
  }

  const designed = (read: Tree<DomNode>): Tree<FomNode> => {
    const root = framed({
      key: 'shell',
      kind: 'instance',
      box: boxAt(read, SHELL),
      text: null,
      children: [
        framed({key: 'icon', kind: 'vector', box: boxAt(read, ICON), text: null, children: []}),
        framed({
          key: 'wrapper',
          kind: 'frame',
          box: boxAt(read, WRAPPER),
          text: null,
          children: [framed({key: 'label', kind: 'text', box: boxAt(read, FIELD), text: SAYS, children: []})],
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
    const {shell, valued, style} = built()
    try {
      const read = readDom({root: shell})

      expect(read.byKey[FIELD]?.text, WHAT_AN_EMPTY_FIELD_PAINTS).toBe(SAYS)
      expect(read.byKey[WRAPPER]?.rendered).toBe(SAYS)
      expect(read.byKey[SHELL]?.rendered).toBe(SAYS)
      expect(readDom({root: valued}).byKey[VALUED]?.text, WHAT_A_VALUE_PAINTS).toBeNull()

      const solved = await Effect.runPromise(
        Effect.gen(function* settle() {
          const composed = yield* composedPairing()
          return yield* runPairing({
            kind: 'fom-dom',
            left: designed(read),
            right: read,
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
    } finally {
      shell.remove()
      valued.remove()
      style.remove()
    }
  })
})
