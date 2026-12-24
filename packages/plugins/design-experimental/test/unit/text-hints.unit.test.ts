import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import type {TextCase} from '../../src/model/typography.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('the words a design states are read against the words the page renders', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [],
    utilities: [],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const designed = (said: {readonly content: string | null; readonly case: TextCase}) => {
    const line: FomNode = {
      key: 'line',
      fingerprint: null,
      name: 'Name',
      kind: 'text',
      box: {x: 16, y: 16, w: 200, h: 40},
      text:
        said.content === null
          ? null
          : {
              content: said.content,
              case: said.case,
              typography: {
                family: 'Inter',
                weight: 400,
                size: 14,
                lineHeight: 14,
                letterSpacing: 0,
                capHeight: 0,
                baseline: 0,
              },
            },
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      clips: null,
      radius: null,
      children: [],
    }
    const frame: FomNode = {
      key: 'card',
      fingerprint: null,
      name: 'Card',
      kind: 'frame',
      box: {x: 0, y: 0, w: 600, h: 72},
      text: null,
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      clips: null,
      radius: null,
      children: [line],
    }
    return {root: frame, byKey: {'0:1': frame, '0:2': line}}
  }

  const rendered = (text: string | null) => {
    const child: DomNode = {
      key: '1',
      fingerprint: null,
      tag: 'span',
      box: {x: 16, y: 16, w: 200, h: 40},
      text,
      textBoxes: null,
      rendered: text,
      marks: [],
      role: null,
      label: null,
      children: [],
    }
    const root: DomNode = {
      key: '0',
      fingerprint: null,
      tag: 'div',
      box: {x: 0, y: 0, w: 600, h: 72},
      text: null,
      textBoxes: null,
      rendered: text,
      marks: [],
      role: null,
      label: null,
      children: [child],
    }
    return {root, byKey: {'0': root, '1': child}}
  }

  const renderedAcross = (said: {readonly first: string; readonly second: string}) => {
    const first: DomNode = {
      key: '2',
      fingerprint: null,
      tag: 'em',
      box: {x: 16, y: 16, w: 90, h: 40},
      text: said.first,
      textBoxes: null,
      rendered: said.first,
      marks: [],
      role: null,
      label: null,
      children: [],
    }
    const second: DomNode = {
      key: '3',
      fingerprint: null,
      tag: 'strong',
      box: {x: 110, y: 16, w: 106, h: 40},
      text: said.second,
      textBoxes: null,
      rendered: said.second,
      marks: [],
      role: null,
      label: null,
      children: [],
    }
    const whole = `${said.first} ${said.second}`
    const link: DomNode = {
      key: '1',
      fingerprint: null,
      tag: 'a',
      box: {x: 16, y: 16, w: 200, h: 40},
      text: null,
      textBoxes: null,
      rendered: whole,
      marks: [],
      role: null,
      label: null,
      children: [first, second],
    }
    const root: DomNode = {
      key: '0',
      fingerprint: null,
      tag: 'div',
      box: {x: 0, y: 0, w: 600, h: 72},
      text: null,
      textBoxes: null,
      rendered: whole,
      marks: [],
      role: null,
      label: null,
      children: [link],
    }
    return {root, byKey: {'0': root, '1': link, '2': first, '3': second}}
  }

  const renderedMixed = (said: {readonly own: string; readonly inner: string; readonly whole: string}) => {
    const inner: DomNode = {
      key: '2',
      fingerprint: null,
      tag: 'em',
      box: {x: 90, y: 16, w: 60, h: 40},
      text: said.inner,
      textBoxes: null,
      rendered: said.inner,
      marks: [],
      role: null,
      label: null,
      children: [],
    }
    const line: DomNode = {
      key: '1',
      fingerprint: null,
      tag: 'h1',
      box: {x: 16, y: 16, w: 200, h: 40},
      text: said.own,
      textBoxes: null,
      rendered: said.whole,
      marks: [],
      role: null,
      label: null,
      children: [inner],
    }
    const root: DomNode = {
      key: '0',
      fingerprint: null,
      tag: 'div',
      box: {x: 0, y: 0, w: 600, h: 72},
      text: null,
      textBoxes: null,
      rendered: said.whole,
      marks: [],
      role: null,
      label: null,
      children: [line],
    }
    return {root, byKey: {'0': root, '1': line, '2': inner}}
  }

  const renderedBroken = (said: {readonly own: string; readonly whole: string}) => {
    const broken: DomNode = {
      key: '3',
      fingerprint: null,
      tag: 'br',
      box: {x: 16, y: 36, w: 0, h: 0},
      text: '',
      textBoxes: null,
      rendered: '',
      marks: [],
      role: null,
      label: null,
      children: [],
    }
    const line: DomNode = {
      key: '2',
      fingerprint: null,
      tag: 'p',
      box: {x: 16, y: 16, w: 200, h: 40},
      text: said.own,
      textBoxes: null,
      rendered: said.whole,
      marks: [],
      role: null,
      label: null,
      children: [broken],
    }
    const wrap: DomNode = {
      key: '1',
      fingerprint: null,
      tag: 'div',
      box: {x: 16, y: 16, w: 200, h: 40},
      text: null,
      textBoxes: null,
      rendered: said.whole,
      marks: [],
      role: null,
      label: null,
      children: [line],
    }
    const root: DomNode = {
      key: '0',
      fingerprint: null,
      tag: 'div',
      box: {x: 0, y: 0, w: 600, h: 72},
      text: null,
      textBoxes: null,
      rendered: said.whole,
      marks: [],
      role: null,
      label: null,
      children: [wrap],
    }
    return {root, byKey: {'0': root, '1': wrap, '2': line, '3': broken}}
  }

  const styled = (key: string): CssomNode => ({
    key,
    fingerprint: null,
    declarations: [],
    properties: {},
    container: null,
  })

  const bare = () => {
    const root = styled('0')
    return {root, byKey: {'0': root, '1': styled('1'), '2': styled('2'), '3': styled('3')}}
  }

  const NO_STAMPS: readonly PageStamp[] = []

  const pairedTo = (fom: string, dom: string): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: fom},
    right: {model: 'dom', key: dom},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  })

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: 2},
  })

  const scored = (input: {
    readonly says: string | null
    readonly case: TextCase
    readonly page: Tree<DomNode>
    readonly at: string
  }) => {
    const edges = [pairedTo('0:1', '0'), pairedTo('0:2', input.at)]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed({content: input.says, case: input.case})
    const cssom = bare()
    const measured: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: input.page,
      cssom,
      stamps: NO_STAMPS,
    }
    const hints = readHints({
      design,
      page: input.page,
      cssom,
      mapping,
      dialect: DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const stated = readStated({design, page: measured, mapping})
    const deltas = deltaMachine(
      {
        hash: 'one',
        agreements: scoreAgreements(stated),
        design,
        stated,
        hints,
        observed: [measured],
        pairs: edges,
        standings: edges.map(standing),
        region: REGION,
      },
      null,
    ).deltas
    return {
      hints: hints.filter((hint) => hint.kind === 'text'),
      deltas: deltas.filter((delta) => delta.hint.kind === 'text'),
    }
  }

  const read = (input: {readonly says: string | null; readonly case: TextCase; readonly renders: string | null}) =>
    scored({says: input.says, case: input.case, page: rendered(input.renders), at: '1'})

  const readAcross = (input: {
    readonly says: string
    readonly case: TextCase
    readonly first: string
    readonly second: string
    readonly at: string
  }) => scored({says: input.says, case: input.case, page: renderedAcross(input), at: input.at})

  const readBroken = (input: {
    readonly says: string
    readonly own: string
    readonly whole: string
    readonly at: string
  }) => scored({says: input.says, case: 'original', page: renderedBroken(input), at: input.at})

  const readMixed = (input: {
    readonly says: string
    readonly own: string
    readonly inner: string
    readonly whole: string
  }) => scored({says: input.says, case: 'original', page: renderedMixed(input), at: '1'})

  it('carries both strings and names the difference the page renders, says nothing where a transform of the page states the case, reports a truncation and a placeholder as what each is, reads a container against the words of its whole subtree in the order the page renders them, lets an ancestor that renders the stated run answer for a fragment, and leaves a container unread where the page reports fewer letters than the texts under it carry', () => {
    const differs = read({says: 'JULIA HUANG', case: 'original', renders: 'Nothing like what it said'})

    expect(differs.hints).toMatchObject([
      {
        kind: 'text',
        target: {model: 'dom', key: '1'},
        design: {model: 'fom', key: '0:2'},
        says: 'JULIA HUANG',
        renders: 'Nothing like what it said',
        difference: 'different-words',
      },
    ])
    expect(differs.deltas).toMatchObject([
      {honoured: 'violated', observed: 'Nothing like what it said', pair: {left: {key: '0:2'}}},
    ])

    const transformed = read({says: 'Julia Huang', case: 'upper', renders: 'JULIA HUANG'})

    expect(
      transformed.hints,
      'the design states a case, and the words the page renders carry that case, so the two agree',
    ).toEqual([])

    const untransformed = read({says: 'Julia Huang', case: 'upper', renders: 'julia huang'})

    expect(
      untransformed.hints,
      'the design states upper case and the page renders lower, which is a departure rather than an agreement folding away',
    ).toMatchObject([{kind: 'text', says: 'JULIA HUANG', renders: 'julia huang', difference: 'different-words'}])
    expect(transformed.deltas).toEqual([])

    const cut = read({says: 'Julia Huang, Lead Designer', case: 'original', renders: 'Julia Huang, Lead…'})

    expect(cut.hints, 'words cut short are a truncation, not a plain difference').toMatchObject([
      {difference: 'truncated', renders: 'Julia Huang, Lead…'},
    ])
    expect(cut.deltas).toMatchObject([{honoured: 'violated', observed: 'Julia Huang, Lead…'}])

    const unsaid = read({says: null, case: 'original', renders: 'Julia Huang'})

    expect(unsaid.hints, 'a design that states no text is no absence to report words against').toEqual([])
    expect(unsaid.deltas).toEqual([])

    const empty = read({says: 'Julia Huang', case: 'original', renders: null})

    expect(empty.hints, 'a page that renders nothing against stated words is a placeholder').toMatchObject([
      {difference: 'placeholder', says: 'Julia Huang', renders: ''},
    ])
    expect(empty.deltas).toMatchObject([{honoured: 'violated', observed: ''}])

    const across = readAcross({says: 'Julia Huang', case: 'original', first: 'Julia', second: 'Huang', at: '1'})

    expect(across.hints, 'the element renders the stated words across its children rather than in itself').toEqual([])
    expect(across.deltas).toEqual([])

    const subtree = readAcross({says: 'Julia Huang', case: 'original', first: 'Julia', second: 'Hwang', at: '1'})

    expect(
      subtree.hints,
      'and a container is read against the words of its whole subtree, never left unread',
    ).toMatchObject([{kind: 'text', says: 'Julia Huang', renders: 'Julia Hwang', difference: 'different-words'}])
    expect(subtree.deltas).toMatchObject([{honoured: 'violated', observed: 'Julia Hwang'}])

    const ancestor = readAcross({says: 'Julia Huang', case: 'original', first: 'Julia', second: 'Huang', at: '3'})

    expect(
      ancestor.hints,
      'the pairing landed on one fragment and an ancestor renders the whole stated run, which answers for it',
    ).toEqual([])
    expect(ancestor.deltas).toEqual([])

    const fragment = readAcross({says: 'Julia Huang', case: 'original', first: 'Julia', second: 'Hwang', at: '3'})

    expect(
      fragment.hints,
      'and where no ancestor renders the stated run the difference is still reported against the paired fragment',
    ).toMatchObject([{kind: 'text', renders: 'Hwang', difference: 'different-words'}])
    expect(fragment.deltas).toMatchObject([{honoured: 'violated', observed: 'Hwang'}])

    const ordered = readMixed({
      says: 'Artist Redefining Architecture with AI-Driven Design',
      own: 'Artist Redefining with AI-Driven Design',
      inner: 'Architecture',
      whole: 'Artist Redefining Architecture with AI-Driven Design',
    })

    expect(
      ordered.hints,
      'a container reads in the order the page renders it, not its own text before its children',
    ).toEqual([])
    expect(ordered.deltas).toEqual([])

    const childless = readBroken({
      says: 'Have some questions?',
      own: 'Have some questions?',
      whole: 'Have some questions?',
      at: '2',
    })

    expect(
      childless.hints,
      'a line break between two runs renders as a break, so the words it separates keep the space the page shows between them',
    ).toEqual([])
    expect(childless.deltas).toEqual([])

    const joined = readBroken({
      says: 'Have some questions?',
      own: 'Have some questions?',
      whole: 'Have some questions?',
      at: '1',
    })

    expect(joined.hints, 'and a container that states nothing of its own joins the readings of its children').toEqual(
      [],
    )
    expect(joined.deltas).toEqual([])

    const short = readMixed({
      says: 'Artist Redefining Architecture with AI-Driven Design',
      own: 'Artist Redefining with AI-Driven Design',
      inner: 'Architecture',
      whole: 'Artist Redefining Architecture with AI-Dri',
    })

    expect(
      short.hints,
      'a page that reports fewer letters than the texts under it carry leaves the container unread, which is not an agreement',
    ).toMatchObject([{kind: 'text', difference: 'unread', renders: null}])
    expect(short.deltas).toMatchObject([{honoured: 'advisory', observed: null}])
  })
})
