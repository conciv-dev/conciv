import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {MediaSchema} from '../../src/hints/media.js'
import {PaintLayerSchema, TypeSchema} from '../../src/hints/type.js'
import type {Declaration} from '../../src/model/declaration.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Mark, Measured} from '../../src/model/nodes.js'
import type {FomPaint} from '../../src/model/paint.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('the media hints', () => {
  it('sizes each kind the way the spec names', () => {
    const target = {model: 'dom', key: 'n1'}
    const design = {model: 'fom', key: 'n1'}
    const icon = {kind: 'media', target, design, as: 'icon', ratio: null, size: '1em', fit: 'none', decorative: false}
    expect(MediaSchema.safeParse(icon).success).toBe(true)
    expect(MediaSchema.safeParse({...icon, size: 'icon-lg'}).success).toBe(true)
    const logo = {
      kind: 'media',
      target,
      design,
      as: 'logo',
      ratio: '3 / 2',
      size: '2em',
      fit: 'contain',
      decorative: false,
    }
    expect(MediaSchema.safeParse(logo).success).toBe(true)
    const art = {kind: 'media', target, design, as: 'art', ratio: '3 / 2', size: '40%', fit: 'cover', decorative: true}
    expect(MediaSchema.safeParse(art).success).toBe(true)
  })

  it('refuses a size that does not follow what the media is', () => {
    const target = {model: 'dom', key: 'n1'}
    const design = {model: 'fom', key: 'n1'}
    const art = {
      kind: 'media',
      target,
      design,
      as: 'art',
      ratio: '3 / 2',
      size: '320px',
      fit: 'contain',
      decorative: true,
    }
    expect(MediaSchema.safeParse(art).success).toBe(false)
    expect(MediaSchema.safeParse({...art, ratio: null, size: 'icon-lg'}).success).toBe(false)
    const logo = {
      kind: 'media',
      target,
      design,
      as: 'logo',
      ratio: null,
      size: '2em',
      fit: 'contain',
      decorative: false,
    }
    expect(MediaSchema.safeParse(logo).success).toBe(false)
    const photo = {
      kind: 'media',
      target,
      design,
      as: 'photo',
      ratio: '3 / 2',
      size: '40%',
      fit: 'none',
      decorative: false,
    }
    expect(MediaSchema.safeParse(photo).success).toBe(false)
  })

  it('trims the half-leading rather than offering a margin', () => {
    const hint = {
      kind: 'type',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      token: {token: 'text.display', as: 'text-display'},
      leading: null,
      tracking: null,
      typeface: null,
      weight: null,
      measure: '24ch',
      lines: null,
      trim: 'cap-alphabetic',
    }
    expect(TypeSchema.safeParse(hint).success).toBe(true)
    expect(
      TypeSchema.safeParse({...hint, token: null}).success,
      'a type hint that states no step, no leading, no tracking, no typeface and no weight states nothing, and is refused',
    ).toBe(false)
  })

  it('refuses a paint layer carrying a hex value', () => {
    const layer = {layer: 'solid', color: '#0b0b0b'}
    expect(PaintLayerSchema.safeParse(layer).success).toBe(false)
  })
})

describe('an image the design states is read against the box the page builds for it', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {tokens: [], utilities: [], scale: null, authored: () => null, containerQueries: false}

  const PHOTO: Box = {x: 16, y: 16, w: 66, h: 66}

  const FRAME: Box = {x: 0, y: 0, w: 600, h: 120}

  const CROPPED: FomPaint = {layer: 'image', source: '', fit: 'cover', repeat: false}

  const FLAT: Box = {x: 16, y: 16, w: 66, h: 0}

  const designed = (fills: readonly FomPaint[], box: Box) => {
    const photo: FomNode = {
      key: 'photo',
      fingerprint: null,
      name: 'Ellipse 9',
      kind: 'image',
      box,
      text: null,
      fills,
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
      ...photo,
      key: 'frame',
      name: 'Card',
      kind: 'frame',
      box: FRAME,
      fills: [],
      children: [photo],
    }
    return {root: frame, byKey: {'0:1': frame, '0:2': photo}}
  }

  const element = (key: string, box: Box, marks: readonly Mark[]): DomNode => ({
    key,
    fingerprint: null,
    tag: 'div',
    box,
    text: null,
    textBoxes: null,
    rendered: null,
    marks,
    role: null,
    label: null,
    children: [],
  })

  const MARKED: readonly Mark[] = [{kind: 'image', source: '', natural: {w: 132, h: 132}, decorative: false}]

  const NO_MARKS: readonly Mark[] = []

  const built = (marks: readonly Mark[]) => {
    const shown = element('1', PHOTO, marks)
    const under: DomNode = {...element('0', FRAME, NO_MARKS), children: [shown]}
    return {root: under, byKey: {'0': under, '1': shown}}
  }

  const declared = (property: string, value: string): Declaration => ({
    property,
    value,
    authored: value,
    specificity: [0, 1, 0],
    order: 0,
  })

  const styled = (properties: Readonly<Record<string, string>>) => {
    const bare: CssomNode = {key: '0', fingerprint: null, declarations: [], properties: {}, container: null}
    const photo: CssomNode = {
      key: '1',
      fingerprint: null,
      declarations: Object.entries(properties).map(([property, value]) => declared(property, value)),
      properties,
      container: null,
    }
    return {root: bare, byKey: {'0': bare, '1': photo}}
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

  const read = (input: {
    readonly fills: readonly FomPaint[]
    readonly properties: Readonly<Record<string, string>>
    readonly marks: readonly Mark[]
    readonly box?: Box
  }) => {
    const edges = [pairedTo('0:1', '0'), pairedTo('0:2', '1')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed(input.fills, input.box ?? PHOTO)
    const page = built(input.marks)
    const cssom = styled(input.properties)
    const measured: Measured = {
      width: 600,
      interval: {from: 600, to: 600, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: page,
      cssom,
      stamps: NO_STAMPS,
    }
    const hints = readHints({
      design,
      page,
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
      hints: hints.filter((hint) => hint.kind === 'media' || hint.kind === 'escape'),
      deltas: deltas.filter((delta) => delta.hint.kind === 'media'),
    }
  }

  it('states the cropped image box the design draws as a ratio and asks after no height at all, reports the page that declares another object-fit as the departure it is, and states no image box at all for a design box with no area to state one of', () => {
    const reported = read({fills: [CROPPED], properties: {'object-fit': 'none'}, marks: MARKED})

    expect(
      reported.hints,
      'a photo is a ratio and a fit, and the height of the box the design drew is neither asked of the project nor escaped when it names no token for it',
    ).toMatchObject([
      {
        kind: 'media',
        target: {model: 'dom', key: '1'},
        design: {model: 'fom', key: '0:2'},
        as: 'photo',
        ratio: '66 / 66',
        size: null,
        fit: 'cover',
        decorative: false,
      },
    ])
    expect(
      MediaSchema.safeParse({...reported.hints[0], size: {utility: 'h-12'}}).success,
      'and no media hint can carry one, because a utility that sizes an axis is no size an icon, a logo or a piece of art states',
    ).toBe(false)
    expect(reported.deltas).toMatchObject([{honoured: 'violated', observed: 'none', pair: {left: {key: '0:2'}}}])

    expect(read({fills: [CROPPED], properties: {'object-fit': 'none'}, marks: MARKED, box: FLAT}).hints).toEqual([])
  })

  it('says a design that states an image and no scale mode states no fit, and a page that carries no mark states nothing about whether the image is decorative, each with a null rather than the cover and the false a default would invent, and reports nothing against the fit the page declares', () => {
    const reported = read({fills: [], properties: {'object-fit': 'cover'}, marks: NO_MARKS})

    expect(reported.hints.filter((hint) => hint.kind === 'media')).toMatchObject([
      {kind: 'media', as: 'photo', ratio: '66 / 66', fit: null, decorative: null},
    ])
    expect(reported.deltas).toMatchObject([{honoured: 'advisory', observed: null, pair: {left: {key: '0:2'}}}])
  })
})
