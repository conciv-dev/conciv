import {describe, expect, it} from 'vitest'
import {listedCatalog} from '../../src/components/rank.js'
import {readRanking} from '../../src/components/ranking.js'
import type {DeclaredRoute, ObservedRoute, RouteReading} from '../../src/model/route.js'
import {NO_ROUTE_COMPONENT, NO_ROUTE_KNOWLEDGE} from '../../src/components/route-seeds.js'
import type {DeclaredComponent, ModuleComponents} from '../../src/components/read-module.js'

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
    readonly local?: readonly string[]
    readonly rendered?: readonly string[]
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
    declared: [
      ...(input.declared ?? []).map((name) => ({name, exported: name})),
      ...(input.local ?? []).map((name): DeclaredComponent => ({name, exported: null})),
    ],
    rendered: input.rendered ?? [],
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

  it('ranks a component a live route renders once above one a dead route renders five times, scores what no route reaches at nothing, answers an empty project with the ranking it would have used, names the specifier of an import it could not place, seeds from the route manifest or from the page a run measured and says which, leaves a layout out of the seed set, states the reason the seeds are unknown rather than guessing, and gives the same order and scores every run', () => {
    const listed = read(PROJECT)
    const button = listed.components.find((one) => one.name === 'Button')
    const legacy = listed.components.find((one) => one.name === 'Legacy')
    const panel = listed.components.find((one) => one.name === 'Panel')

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

    expect(legacy?.rank, 'a component no route reaches scores at nothing and says no route reaches it').toEqual({
      score: 0,
      usedBy: 1,
      routes: 0,
    })
    expect(panel?.rank).toEqual({score: 0, usedBy: 0, routes: 0})

    const empty = read([])
    const routeless = read([walked({file: 'src/card.tsx', declared: ['Card']})])

    expect(
      empty,
      'a project with no routes and no components answers empty, with the ranking it would use, and with nothing available beside it, because every answer carries the column the lookup answers in whether or not it found anything',
    ).toEqual({
      components: [],
      available: [],
      rest: 0,
      total: 0,
      unresolved: [],
      ranking: RANKING,
      seeds: {mode: 'uniform', source: null, routes: [], unseeded: NO_ROUTE_COMPONENT},
    })
    expect(routeless.components.map((one) => one.name)).toEqual(['Card'])
    expect(routeless.components[0]?.rank).toEqual({score: 1, usedBy: 0, routes: null})

    const ghosted = read([
      walked({
        file: 'src/routes/home.tsx',
        declared: ['Home'],
        imported: [local('Ghost', '@/missing/ghost', null)],
        used: [local('Ghost', '@/missing/ghost', null)],
      }),
    ])

    expect(
      ghosted.components.map((one) => [one.name, one.role]),
      'a component whose import never resolved is listed with the specifier it could not place',
    ).toEqual([
      ['Ghost', 'part'],
      ['Home', 'page'],
    ])
    expect(ghosted).toMatchObject({rest: 0, total: 2})
    expect(ghosted.components[0]).toMatchObject({
      tier: null,
      file: null,
      pkg: null,
      unresolved: '@/missing/ghost',
      renders: 1,
    })

    expect(
      () => readRanking({ranking: {dampingFactor: 0.9}}),
      'a misspelled ranking knob is refused where the options enter',
    ).toThrow()
    expect(() => readRanking({ranking: {damping: 2}})).toThrow()
    expect(readRanking({figmaDesktopServer: true, ranking: {damping: 0.5}}).damping).toBe(0.5)

    const ungraphed = read(PROJECT, unknown(NO_ROUTE_KNOWLEDGE))
    const ungraphedButton = ungraphed.components.find((one) => one.name === 'Button')
    const ungraphedPanel = ungraphed.components.find((one) => one.name === 'Panel')

    expect(
      ungraphed.seeds,
      'with nothing stating the routes the ranking runs on the component graph alone and makes no page and part split',
    ).toEqual({mode: 'uniform', source: null, routes: [], unseeded: NO_ROUTE_KNOWLEDGE})
    expect(ungraphed.components.every((one) => one.role === null)).toBe(true)
    expect(ungraphed.components.every((one) => one.rank.routes === null)).toBe(true)
    expect(ungraphedButton?.rank.score).toBeGreaterThan(NOTHING)
    expect(ungraphedButton?.rank.score).toBeGreaterThan(ungraphedPanel?.rank.score ?? ONE)

    expect(listed.seeds, 'the files the route manifest names seed the ranking, and it says they declared it').toEqual({
      mode: 'personalized',
      source: 'declared',
      routes: ['/'],
      unseeded: null,
    })
    expect(
      listed.components.map((one) => [one.name, one.role]),
      'and that seeding is the order above',
    ).toEqual([
      ['Button', 'part'],
      ['Legacy', 'part'],
      ['Card', 'part'],
      ['Panel', 'part'],
      ['Home', 'page'],
    ])

    const measured = read(PROJECT, observed([{route: '/', components: ['Home']}]))

    expect(
      measured.seeds,
      'and where no plugin declares the routes the components a measured page rendered seed it instead',
    ).toEqual({mode: 'personalized', source: 'observed', routes: ['/'], unseeded: null})
    expect(measured.components.find((one) => one.name === 'Home')?.role).toBe('page')
    expect(measured.components.find((one) => one.name === 'Legacy')?.rank).toEqual({score: 0, usedBy: 1, routes: 0})

    const wrapped: readonly ModuleComponents[] = [
      walked({
        file: 'src/routes/root.tsx',
        declared: ['Shell'],
        imported: [local('Home', '@/home', 'src/routes/home.tsx')],
        used: [local('Home', '@/home', 'src/routes/home.tsx')],
      }),
      walked({file: 'src/routes/home.tsx', declared: ['Home'], imported: [kit('Button')], used: [kit('Button')]}),
    ]
    const layered = read(
      wrapped,
      declared([
        {path: '/', kind: 'layout', file: 'src/routes/root.tsx'},
        {path: '/home', kind: 'page', file: 'src/routes/home.tsx'},
      ]),
    )
    const shell = layered.components.find((one) => one.name === 'Shell')
    const wrappedButton = layered.components.find((one) => one.name === 'Button')

    expect(layered.seeds, 'a layout stays out of the seed set so it does not outrank the pages it wraps').toEqual({
      mode: 'personalized',
      source: 'declared',
      routes: ['/home'],
      unseeded: null,
    })
    expect(shell?.role).toBe('part')
    expect(shell?.rank.score).toBe(0)
    expect(wrappedButton?.rank.score).toBeGreaterThan(NOTHING)

    const unreadable = 'src/routeTree.gen.ts could not be read'
    const unseeded = read(PROJECT, unknown(unreadable))

    expect(
      unseeded.seeds,
      'a route manifest that could not be read is stated as the reason, never guessed around',
    ).toEqual({mode: 'uniform', source: null, routes: [], unseeded: unreadable})
    expect(unseeded.components.every((one) => one.rank.routes === null)).toBe(true)

    const twice = read([...PROJECT].toReversed())

    expect(
      twice.components.map((one) => one.name),
      'the same modules give the same order and the same scores every run',
    ).toEqual(listed.components.map((one) => one.name))
    expect(twice.components.map((one) => one.rank)).toEqual(listed.components.map((one) => one.rank))
  })
})
