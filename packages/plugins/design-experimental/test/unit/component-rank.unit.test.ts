import {describe, expect, it} from 'vitest'
import {listedCatalog} from '../../src/components/rank.js'
import {readRanking} from '../../src/components/ranking.js'
import type {ModuleComponents} from '../../src/components/read-module.js'
import {
  NO_ROUTE_COMPONENT,
  NO_ROUTE_KNOWLEDGE,
  type DeclaredRoute,
  type ObservedRoute,
  type RouteReading,
} from '../../src/components/route-seeds.js'

describe('the order the component catalog answers in', () => {
  const LISTED = 20

  const NOTHING = 0

  const ONE = 1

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

  const declared = (routes: readonly DeclaredRoute[]): RouteReading => ({source: 'declared', declared: routes})

  const observed = (routes: readonly ObservedRoute[]): RouteReading => ({source: 'observed', observed: routes})

  const unknown = (reason: string): RouteReading => ({source: null, unseeded: reason})

  const HOME = declared([{path: '/', kind: 'page', file: 'src/routes/home.tsx'}])

  const read = (modules: readonly ModuleComponents[], reading: RouteReading = HOME) =>
    listedCatalog({modules, marks: {}, ranking: RANKING, reading, limit: LISTED})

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

    expect(empty).toEqual({
      components: [],
      rest: 0,
      total: 0,
      unresolved: [],
      ranking: RANKING,
      seeds: {mode: 'uniform', source: null, routes: [], unseeded: NO_ROUTE_COMPONENT},
    })
    expect(routeless.components.map((one) => one.name)).toEqual(['Card'])
    expect(routeless.components[0]?.rank).toEqual({score: 1, usedBy: 0, routes: null})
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

  it('ranks on the component graph alone when nothing states the routes, and makes no page and part split', () => {
    const listed = read(PROJECT, unknown(NO_ROUTE_KNOWLEDGE))
    const button = listed.components.find((one) => one.name === 'Button')
    const panel = listed.components.find((one) => one.name === 'Panel')

    expect(listed.seeds).toEqual({mode: 'uniform', source: null, routes: [], unseeded: NO_ROUTE_KNOWLEDGE})
    expect(listed.components.every((one) => one.role === null)).toBe(true)
    expect(listed.components.every((one) => one.rank.routes === null)).toBe(true)
    expect(button?.rank.score).toBeGreaterThan(NOTHING)
    expect(button?.rank.score).toBeGreaterThan(panel?.rank.score ?? ONE)
  })

  it('seeds the ranking from the files the route manifest names and says they declared it', () => {
    const listed = read(PROJECT)

    expect(listed.seeds).toEqual({mode: 'personalized', source: 'declared', routes: ['/'], unseeded: null})
    expect(listed.components.map((one) => [one.name, one.role])).toEqual([
      ['Button', 'part'],
      ['Legacy', 'part'],
      ['Card', 'part'],
      ['Panel', 'part'],
      ['Home', 'page'],
    ])
  })

  it('seeds the ranking from the components a measured page rendered when no plugin declares the routes', () => {
    const listed = read(PROJECT, observed([{route: '/', components: ['Home']}]))

    expect(listed.seeds).toEqual({mode: 'personalized', source: 'observed', routes: ['/'], unseeded: null})
    expect(listed.components.find((one) => one.name === 'Home')?.role).toBe('page')
    expect(listed.components.find((one) => one.name === 'Legacy')?.rank).toEqual({score: 0, usedBy: 1, routes: 0})
  })

  it('leaves a layout out of the seed set so it does not outrank the pages it wraps', () => {
    const wrapped: readonly ModuleComponents[] = [
      walked({
        file: 'src/routes/root.tsx',
        declared: ['Shell'],
        imported: [local('Home', '@/home', 'src/routes/home.tsx')],
        used: [local('Home', '@/home', 'src/routes/home.tsx')],
      }),
      walked({file: 'src/routes/home.tsx', declared: ['Home'], imported: [kit('Button')], used: [kit('Button')]}),
    ]
    const listed = read(
      wrapped,
      declared([
        {path: '/', kind: 'layout', file: 'src/routes/root.tsx'},
        {path: '/home', kind: 'page', file: 'src/routes/home.tsx'},
      ]),
    )
    const shell = listed.components.find((one) => one.name === 'Shell')
    const button = listed.components.find((one) => one.name === 'Button')

    expect(listed.seeds).toEqual({mode: 'personalized', source: 'declared', routes: ['/home'], unseeded: null})
    expect(shell?.role).toBe('part')
    expect(shell?.rank.score).toBe(0)
    expect(button?.rank.score).toBeGreaterThan(NOTHING)
  })

  it('states the reason the seeds are unknown instead of guessing when the route manifest could not be read', () => {
    const unreadable = 'src/routeTree.gen.ts could not be read'
    const listed = read(PROJECT, unknown(unreadable))

    expect(listed.seeds).toEqual({mode: 'uniform', source: null, routes: [], unseeded: unreadable})
    expect(listed.components.every((one) => one.rank.routes === null)).toBe(true)
  })

  it('gives the same order and the same scores every run of the same modules', () => {
    const once = read(PROJECT)
    const twice = read([...PROJECT].toReversed())

    expect(twice.components.map((one) => one.name)).toEqual(once.components.map((one) => one.name))
    expect(twice.components.map((one) => one.rank)).toEqual(once.components.map((one) => one.rank))
  })
})
