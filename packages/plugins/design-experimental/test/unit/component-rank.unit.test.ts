import {describe, expect, it} from 'vitest'
import {listedCatalog} from '../../src/components/rank.js'
import {readRanking} from '../../src/components/ranking.js'
import type {ModuleComponents} from '../../src/components/read-module.js'

describe('the order the component catalog answers in', () => {
  const LISTED = 20

  const RANKING = readRanking({})

  const kit = (name: string) => ({name, exported: name, specifier: '@acme/ui', pkg: '@acme/ui', file: null})

  const local = (name: string, specifier: string, file: string | null) => ({
    name,
    exported: name,
    specifier,
    pkg: null,
    file,
  })

  const rendered = (each: {
    readonly name: string
    readonly pkg: string | null
    readonly specifier: string
    readonly file: string | null
  }) => ({...each, exported: each.name, version: null, props: []})

  const walked = (input: {
    readonly file: string
    readonly declared?: readonly string[]
    readonly imported?: readonly {
      readonly name: string
      readonly specifier: string
      readonly pkg: string | null
      readonly file: string | null
    }[]
    readonly used?: readonly {
      readonly name: string
      readonly specifier: string
      readonly pkg: string | null
      readonly file: string | null
    }[]
  }): ModuleComponents => ({
    file: input.file,
    declared: (input.declared ?? []).map((name) => ({name, exported: name})),
    imported: (input.imported ?? []).map((each) => ({...each, exported: each.name})),
    used: (input.used ?? []).map(rendered),
    unresolved: [],
  })

  const PROJECT: readonly ModuleComponents[] = [
    walked({
      file: 'src/routes/home.tsx',
      declared: ['Home'],
      imported: [local('Card', '@/card', 'src/card.tsx')],
      used: [local('Card', '@/card', 'src/card.tsx')],
    }),
    walked({
      file: 'src/card.tsx',
      declared: ['Card'],
      imported: [kit('Button')],
      used: [kit('Button')],
    }),
    walked({
      file: 'src/dead/panel.tsx',
      declared: ['Panel'],
      imported: [kit('Legacy')],
      used: [kit('Legacy'), kit('Legacy'), kit('Legacy'), kit('Legacy'), kit('Legacy')],
    }),
  ]

  const read = (modules: readonly ModuleComponents[]) =>
    listedCatalog({modules, marks: {}, ranking: RANKING, limit: LISTED})

  it('ranks a component one card on a route renders once above one a dead route renders five times', () => {
    const listed = read(PROJECT)
    const button = listed.components.find((one) => one.name === 'Button')
    const legacy = listed.components.find((one) => one.name === 'Legacy')

    expect(listed.components.map((one) => [one.name, one.role])).toEqual([
      ['Button', 'part'],
      ['Legacy', 'part'],
      ['Card', 'part'],
      ['Panel', 'part'],
      ['Home', 'page'],
    ])
    expect(button?.rank).toEqual({score: expect.any(Number), usedBy: 1, routes: 1})
    expect(button?.renders).toBe(1)
    expect(legacy?.renders).toBe(5)
    expect(button?.rank.score).toBeGreaterThan(legacy?.rank.score ?? 1)
    expect(listed.ranking).toEqual({
      damping: 0.85,
      epsilon: 0.000001,
      iterations: 100,
      renderWeight: 1,
      importWeight: 0.25,
      repeatedRenders: 'once',
    })
  })

  it('scores a component no route reaches at nothing and says no route reaches it', () => {
    const listed = read(PROJECT)
    const legacy = listed.components.find((one) => one.name === 'Legacy')
    const panel = listed.components.find((one) => one.name === 'Panel')

    expect(legacy?.rank).toEqual({score: 0, usedBy: 1, routes: 0})
    expect(panel?.rank).toEqual({score: 0, usedBy: 0, routes: 0})
  })

  it('answers a project with no routes and no components with an empty catalog and the ranking it would use', () => {
    const empty = read([])
    const routeless = read([walked({file: 'src/card.tsx', declared: ['Card']})])

    expect(empty).toEqual({components: [], rest: 0, total: 0, unresolved: [], ranking: RANKING})
    expect(routeless.components.map((one) => one.name)).toEqual(['Card'])
    expect(routeless.components[0]?.rank).toEqual({score: 1, usedBy: 0, routes: 0})
  })

  it('lists a component whose import never resolved with the specifier it could not place', () => {
    const listed = read([
      walked({
        file: 'src/routes/home.tsx',
        declared: ['Home'],
        imported: [local('Ghost', '@/missing/ghost', null)],
        used: [local('Ghost', '@/missing/ghost', null)],
      }),
    ])

    expect(listed.components.map((one) => [one.name, one.role])).toEqual([
      ['Ghost', 'part'],
      ['Home', 'page'],
    ])
    expect(listed).toMatchObject({rest: 0, total: 2})
    expect(listed.components[0]).toMatchObject({
      tier: null,
      file: null,
      pkg: null,
      unresolved: '@/missing/ghost',
      renders: 1,
    })
  })

  it('refuses a misspelled ranking knob where the options enter', () => {
    expect(() => readRanking({ranking: {dampingFactor: 0.9}})).toThrow()
    expect(() => readRanking({ranking: {damping: 2}})).toThrow()
    expect(readRanking({figmaDesktopServer: true, ranking: {damping: 0.5}}).damping).toBe(0.5)
  })

  it('gives the same order and the same scores every run of the same modules', () => {
    const once = read(PROJECT)
    const twice = read([...PROJECT].toReversed())

    expect(twice.components.map((one) => one.name)).toEqual(once.components.map((one) => one.name))
    expect(twice.components.map((one) => one.rank)).toEqual(once.components.map((one) => one.rank))
  })
})
