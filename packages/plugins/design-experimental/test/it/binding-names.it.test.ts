import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {Effect, Layer, Ref} from 'effect'
import {describe, expect, it} from 'vitest'
import {deltaE2000, readLab} from '../../src/check/color-scorer.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Dialect} from '../../src/model/dialect.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {readLengthPx} from '../../src/vocabulary/css-harvest.js'
import {Vocabulary} from '../../src/services/vocabulary.js'
import type {BundlerHarvest} from '../../src/vocabulary/css-harvest.js'
import {projectVocabularyLayer} from '../../src/vocabulary/project-vocabulary.js'
import {
  PLAYGROUND_PAIRS,
  PLAYGROUND_PROJECT,
  readPlaygroundDesign,
  readPlaygroundVariables,
} from '../utils/playground/playground-pair.js'

describe('what a Figma variable name finds in the project the design is checked against', () => {
  const PLAYGROUND_TOKENS = 41

  const BOUND_VARIABLES = 46

  const NAMING_NOTHING = 37

  const NAMING_LENGTHS = 33

  const APART = 2

  const NO_BINDING: Binding = {variable: '', properties: new Set(), stated: ''}

  const PAINT_PROPERTIES: readonly string[] = ['fill', 'fills', 'strokes']

  const slug = (name: string): string => name.toLowerCase().replaceAll(' ', '-').replaceAll('/', '-')

  const tail = (name: string): string => slug(name.split('/').at(-1) ?? name)

  const spellings = (name: string): readonly string[] => [
    `--${slug(name)}`,
    `--${tail(name)}`,
    `--color-${tail(name)}`,
    `--text-${tail(name)}`,
    `--spacing-${tail(name)}`,
    `--radius-${tail(name)}`,
    `--font-weight-${tail(name)}`,
    `--leading-${tail(name)}`,
    `--tracking-${tail(name)}`,
  ]

  type Binding = {readonly variable: string; readonly properties: ReadonlySet<string>; readonly stated: string}

  const walk = (node: FomNode): readonly FomNode[] => [node, ...node.children.flatMap(walk)]

  type Kind = 'colour' | 'length' | 'unread'

  const readKind = (value: string): Kind => {
    if (readLab(value) !== null) return 'colour'
    return readLengthPx(value) === null ? 'unread' : 'length'
  }

  const named = (input: {
    readonly dialect: Dialect
    readonly variable: string
    readonly stated: string
  }): string | null => {
    const wanted = readKind(input.stated)
    if (wanted === 'unread') return null
    return (
      spellings(input.variable)
        .flatMap((spelled) => input.dialect.tokens.filter((token) => token.name === spelled))
        .find((token) => readKind(token.value) === wanted)?.name ?? null
    )
  }

  const apartBy = (input: {readonly dialect: Dialect; readonly token: string; readonly stated: string}): number => {
    const entry = input.dialect.tokens.find((token) => token.name === input.token)
    const design = readLab(input.stated)
    const project = entry === undefined ? null : readLab(entry.value)
    if (design === null || project === null) return Number.NaN
    return Number(deltaE2000(design, project).toFixed(APART))
  }

  const read = Effect.gen(function* readBindings() {
    const dialect = yield* (yield* Vocabulary).spoken()
    const stated = new Map<string, string>()
    const spelled = new Map<string, string>()
    const bound = new Map<string, Set<string>>()
    for (const pair of PLAYGROUND_PAIRS) {
      for (const [name, value] of Object.entries(yield* readPlaygroundVariables(pair))) stated.set(slug(name), value)
      const tree = yield* readPlaygroundDesign(pair)
      const note = (variable: string, property: string) => {
        if (!spelled.has(slug(variable))) spelled.set(slug(variable), variable)
        bound.set(slug(variable), (bound.get(slug(variable)) ?? new Set<string>()).add(property))
      }
      for (const node of walk(tree.root)) {
        for (const [property, variable] of Object.entries(node.variables)) note(variable, property)
        for (const fill of node.fills)
          if (fill.layer === 'solid' && fill.color.token !== null) note(fill.color.token, 'fill')
      }
    }
    const bindings = new Map<string, Binding>()
    for (const [key, properties] of bound)
      bindings.set(key, {variable: spelled.get(key) ?? key, properties, stated: stated.get(key) ?? ''})
    return {dialect, bindings}
  })

  const layer = Layer.provide(
    Layer.unwrap(
      Effect.map(Ref.make<BundlerHarvest>(new Map()), (harvest) =>
        projectVocabularyLayer({root: PLAYGROUND_PROJECT, harvest}),
      ),
    ),
    Layer.merge(NodeFileSystem.layer, NodePath.layer),
  )

  it('agrees with the project where a bound name and a token name the same colour, and elsewhere either finds no token of that name or finds one stating another colour', async () => {
    const {dialect, bindings} = await Effect.runPromise(read.pipe(Effect.provide(layer)))

    expect(dialect.tokens).toHaveLength(PLAYGROUND_TOKENS)

    const background = bindings.get('background')
    expect(background?.stated).toBe('#ffffff')
    expect(named({dialect, variable: 'background', stated: '#ffffff'})).toBe('--background')
    expect(apartBy({dialect, token: '--background', stated: '#ffffff'})).toBeLessThan(
      MEASURED_TOLERANCES.color.flatAreaDeltaE2000,
    )

    const matched = new Map(
      [...bindings.entries()].flatMap(([variable, binding]) => {
        const token = named({dialect, variable: binding.variable, stated: binding.stated})
        return token === null
          ? []
          : [[variable, `${token} apart by ${String(apartBy({dialect, token, stated: binding.stated}))}`] as const]
      }),
    )

    expect(bindings.size).toBe(BOUND_VARIABLES)
    expect(Object.fromEntries(matched)).toEqual({
      background: '--background apart by 0.01',
      'outline-background': '--background apart by 0.01',
      'default-background': '--background apart by 97.87',
      foreground: '--foreground apart by 4.82',
      'card-foreground': '--card-foreground apart by 4.82',
      'muted-foreground': '--muted-foreground apart by 13.91',
      primary: '--primary apart by 5.93',
      border: '--border apart by 2.1',
      'outline-border': '--border apart by 2.1',
    })

    expect(
      [...bindings.values()].filter(
        (binding) => named({dialect, variable: binding.variable, stated: binding.stated}) === null,
      ),
    ).toHaveLength(NAMING_NOTHING)

    const painting = ([, binding]: readonly [string, Binding]): boolean =>
      [...binding.properties].every((property) => PAINT_PROPERTIES.includes(property))
    const lengths = [...bindings.entries()].filter((entry) => !painting(entry))
    expect(lengths).toHaveLength(NAMING_LENGTHS)
    expect(
      lengths.filter(([, binding]) => named({dialect, variable: binding.variable, stated: binding.stated}) !== null),
    ).toEqual([])
    expect(
      [...matched.keys()].filter((variable) => !painting([variable, bindings.get(variable) ?? NO_BINDING])),
    ).toEqual([])
  })
})
