import {describe, expect, it} from 'vitest'
import {codeComponentKey, heldCorrespondence} from '../../src/components/fom-com.js'
import type {Component, ComponentProp} from '../../src/model/component.js'
import type {FomNode} from '../../src/model/nodes.js'
import {readFingerprint, type Tree} from '../../src/model/tree.js'

describe('a design frame is related to the component the code renders', () => {
  const prop = (name: string): ComponentProp => ({name, kind: 'enum', uses: 3})

  const component = (
    name: string,
    over: {readonly props?: readonly ComponentProp[]; readonly specifier?: string} = {},
  ): Component => ({
    standing: 'in-use',
    name,
    role: 'part',
    tier: 'kit',
    specifier: over.specifier ?? '@acme/ui',
    pkg: over.specifier ?? '@acme/ui',
    version: '1.0.0',
    file: null,
    exported: name,
    unresolved: null,
    importLine: `import {${name}} from '${over.specifier ?? '@acme/ui'}'`,
    why: null,
    props: [...(over.props ?? [])],
    imports: 2,
    renders: 4,
    rank: {score: 0.5, usedBy: 2, routes: 1},
    mark: null,
  })

  const node = (
    key: string,
    over: {
      readonly name?: string
      readonly kind?: FomNode['kind']
      readonly variants?: Readonly<Record<string, string>>
      readonly children?: readonly FomNode[]
    } = {},
  ): FomNode => ({
    key,
    fingerprint: readFingerprint(`fp-${key}`),
    name: over.name ?? key,
    kind: over.kind ?? 'frame',
    box: {x: 0, y: 0, w: 100, h: 40},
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
    ink: null,
    variants: over.variants ?? {},
    clips: null,
    radius: null,
    children: [...(over.children ?? [])],
  })

  const design = (nodes: readonly FomNode[]): Tree<FomNode> => {
    const [root] = nodes
    if (root === undefined) throw new Error('a design has a root')
    return {root, byKey: Object.fromEntries(nodes.map((one) => [one.key, one]))}
  }

  const anchoredAt = (nodes: readonly FomNode[]): ReadonlySet<string> => new Set(nodes.map((one) => `fom:${one.key}`))

  it('carries the variant agreement in the confidence and names the component it points at', () => {
    const button = component('Button', {props: [prop('variant'), prop('size')]})
    const nodes = [node('1', {name: 'Button', kind: 'instance', variants: {Variant: 'Primary', Size: 'md'}})]
    const related = heldCorrespondence({
      design: design(nodes),
      components: [button, component('Card')],
      anchored: anchoredAt(nodes),
    })
    expect(related.edges).toHaveLength(1)
    const [edge] = related.edges
    expect(edge?.right).toEqual({model: 'com', key: '@acme/ui#Button'})
    expect(edge?.relation).toBe('equivalent')
    expect(edge?.confidence).toBeCloseTo(0.9)
    expect(related.standings[0]?.standing.state).toBe('matched')
    expect(related.nodes).toEqual([
      {
        model: 'com',
        key: codeComponentKey(button),
        parentKey: null,
        name: null,
        box: null,
        text: null,
        fingerprint: null,
        appearance: null,
        unitKey: null,
      },
    ])
  })

  it('relates many to many and reads a name alone as weaker than a name the props agree with', () => {
    const nodes = [
      node('1', {name: 'Icon Button', children: [node('2')]}),
      node('3', {name: 'Button', kind: 'instance', variants: {Variant: 'Primary'}}),
      node('4', {name: 'Button', kind: 'instance', variants: {Variant: 'Ghost'}}),
      node('5', {name: 'button'}),
      node('6', {name: 'BUTTON', variants: {Tone: 'Bright'}}),
      node('7', {name: 'wand-sparkles'}),
    ]
    const related = heldCorrespondence({
      design: design(nodes),
      components: [component('Button', {props: [prop('variant')]}), component('Icon'), component('WandSparkles')],
      anchored: anchoredAt(nodes),
    })
    expect(
      related.edges.map((edge) => [edge.left.key, edge.right.key, edge.relation, edge.confidence > 0.6] as const),
    ).toEqual([
      ['1', '@acme/ui#Button', 'contains', false],
      ['1', '@acme/ui#Icon', 'contains', false],
      ['3', '@acme/ui#Button', 'equivalent', true],
      ['4', '@acme/ui#Button', 'equivalent', true],
      ['7', '@acme/ui#WandSparkles', 'equivalent', false],
    ])
    expect(related.standings.map((entry) => entry.standing.state)).toEqual([
      'tentative',
      'tentative',
      'matched',
      'matched',
      'matched',
    ])
  })

  it('writes nothing where no component plausibly matches, and drops a pair whose design node no producer named', () => {
    const unmatched: FomNode[] = [
      node('1', {name: 'Hero Illustration'}),
      node('2', {name: 'Button', kind: 'text'}),
      node('2560:679', {name: 'Frame', children: [node('path', {kind: 'vector'})]}),
      node('3', {name: 'Group 42', kind: 'group'}),
      {...node('4', {name: 'Camera'}), fills: [{layer: 'image', source: 'photo', fit: 'cover', repeat: false}]},
    ]
    expect(
      heldCorrespondence({
        design: design(unmatched),
        components: [
          component('Button'),
          component('Group42'),
          component('Frame', {specifier: 'lucide-react'}),
          component('Camera', {specifier: 'lucide-react'}),
        ],
        anchored: anchoredAt(unmatched),
      }),
    ).toEqual({edges: [], standings: [], nodes: [], dropped: []})
    const unnamed = [node('1', {name: 'Button', kind: 'instance'})]
    const dropped = heldCorrespondence({
      design: design(unnamed),
      components: [component('Button')],
      anchored: new Set(),
    })
    expect(dropped.edges).toEqual([])
    expect(dropped.dropped).toEqual(['fom-com|fom:1|com:@acme/ui#Button'])
  })
})
