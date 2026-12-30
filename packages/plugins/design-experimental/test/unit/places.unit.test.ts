import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Edge} from '../../src/model/edge.js'
import type {PageStamp} from '../../src/page/stamps.js'
import type {Component} from '../../src/model/component.js'
import {SourcedTargetSchema} from '../../src/tools/schemas.js'
import {readSourcePlaces} from '../../src/tools/source-place.js'

describe('a place names the component a finding sits in', () => {
  const hintOn = (design: string, target: string): Hint => ({
    kind: 'flow',
    target: {model: 'dom', key: target},
    design: {model: 'fom', key: design},
    axis: 'row',
    wrap: 'none',
    align: 'start',
    justify: 'start',
  })

  const relatedTo = (input: {
    readonly design: string
    readonly key: string
    readonly confidence: number
    readonly margin: number
  }): Edge => ({
    kind: 'fom-com',
    left: {model: 'fom', key: input.design},
    right: {model: 'com', key: input.key},
    relation: 'equivalent',
    reason: {by: 'name', term: 'Button'},
    confidence: input.confidence,
    margin: input.margin,
    moved: null,
  })

  const button: Component = {
    standing: 'in-use',
    name: 'Button',
    role: 'part',
    tier: 'app',
    specifier: '@/components/ui/button',
    pkg: null,
    version: null,
    file: 'app/components/ui/button.tsx',
    exported: 'Button',
    unresolved: null,
    importLine: "import {Button} from '@/components/ui/button'",
    why: null,
    props: [{name: 'tone', kind: 'enum', uses: 3}],
    imports: 4,
    renders: 9,
    rank: {score: 0.42, usedBy: 4, routes: 2},
    mark: null,
  }

  const stamped = (input: {readonly node: string; readonly site: string}): PageStamp => ({
    node: input.node,
    key: input.node,
    site: input.site,
    list: null,
    tag: 'div',
    parent: null,
  })

  it('carries the component a fom-com edge names with the import line and rank an agent fixing the finding needs, keeps the strongest edge when a node relates to several components, says a relation is stale rather than dropping it when the catalog no longer exports that key, and leaves a node with no edge exactly as it was', () => {
    const places = readSourcePlaces({
      hints: [hintOn('0:1', '0'), hintOn('0:2', '1'), hintOn('0:3', '2')],
      also: [],
      stamps: [stamped({node: '0', site: 'app/page.tsx:12:4'})],
      openings: [],
      route: '/',
      correspondence: [
        relatedTo({design: '0:1', key: '@/components/ui/button#Button', confidence: 0.9, margin: 0.4}),
        relatedTo({design: '0:1', key: '@/components/ui/badge#Badge', confidence: 0.6, margin: 0.1}),
        relatedTo({design: '0:2', key: '@/components/ui/card#Card', confidence: 0.7, margin: 0.2}),
      ],
      components: [button],
    })

    expect(places.map((place) => SourcedTargetSchema.parse(place))).toEqual(places)
    expect(places).toEqual([
      {
        target: {model: 'dom', key: '0'},
        component: {
          state: 'named',
          name: 'Button',
          importLine: "import {Button} from '@/components/ui/button'",
          specifier: '@/components/ui/button',
          exported: 'Button',
          relation: 'equivalent',
          confidence: 0.9,
          rank: {score: 0.42, usedBy: 4, routes: 2},
          renders: 9,
        },
        source: {file: 'app/page.tsx', line: 12, column: 4, component: 'div', props: []},
        unread: null,
      },
      {
        target: {model: 'dom', key: '1'},
        component: {
          state: 'stale',
          key: '@/components/ui/card#Card',
          relation: 'equivalent',
          confidence: 0.7,
        },
        source: null,
        unread: null,
      },
      {target: {model: 'dom', key: '2'}, component: null, source: null, unread: null},
    ])
  })

  it('says the run read no stamp anywhere rather than reporting every node as one that carries no stamp, and still names the component the design relates to', () => {
    const asked = {
      hints: [hintOn('0:1', '0'), hintOn('0:2', '1')],
      also: [],
      openings: [],
      route: '/',
      correspondence: [relatedTo({design: '0:1', key: '@/components/ui/button#Button', confidence: 0.9, margin: 0.4})],
      components: [button],
    }
    const read = readSourcePlaces({...asked, stamps: []})

    expect(read.map((place) => SourcedTargetSchema.parse(place))).toEqual(read)
    expect(
      read.map((place) => place.unread),
      'a run that read no stamp table says so on every place it could not look up, in its own field',
    ).toEqual([expect.stringContaining('no stamp anywhere'), expect.stringContaining('no stamp anywhere')])
    expect(
      read.every((place) => place.source === null),
      'a place the run never looked up names no source',
    ).toBe(true)
    expect(read[0]?.component?.state, 'the component a fom-com edge names is read without the page stamps').toBe(
      'named',
    )
    expect(
      readSourcePlaces({...asked, stamps: [stamped({node: '0', site: 'app/page.tsx:12:4'})]}).map(
        (place) => place.unread,
      ),
      'a run that read a stamp table says nothing of the sort, however many of its nodes carry no stamp',
    ).toEqual([null, null])
  })
})
