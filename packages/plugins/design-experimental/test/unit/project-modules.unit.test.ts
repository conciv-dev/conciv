import {join} from 'node:path'
import {Effect, FileSystem} from 'effect'
import {describe, expect, it} from 'vitest'
import {mkdir, writeFile} from 'node:fs/promises'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {listedCatalog} from '../../src/components/rank.js'
import type {RouteReading} from '../../src/model/route.js'
import {readRanking} from '../../src/components/ranking.js'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {projectModules} from '../../src/components/project-modules.js'
import {NO_ROUTE_KNOWLEDGE} from '../../src/components/route-seeds.js'

describe('the catalog reads the components the project writes', () => {
  const LISTED = 20

  const ALIAS_MARK = '@/'

  it('lists a component a route imports through an alias, with no page built yet', async () => {
    const root = tempDir('design-components-')
    await mkdir(join(root, 'src', 'components', 'ui'), {recursive: true})
    await mkdir(join(root, 'src', 'routes'), {recursive: true})
    await mkdir(join(root, 'node_modules', 'vendored'), {recursive: true})
    await writeFile(
      join(root, 'src', 'components', 'ui', 'badge.tsx'),
      'export function Badge() {\n  return <span />\n}\n',
    )
    await writeFile(
      join(root, 'node_modules', 'vendored', 'index.tsx'),
      'export function Vendored() {\n  return <i />\n}\n',
    )
    await writeFile(
      join(root, 'src', 'routes', 'pricing.tsx'),
      [
        "import {Badge} from '@/components/ui/badge'",
        '',
        'function Plan() {',
        "  return <Badge tone='loud' />",
        '}',
        '',
        'function Pricing() {',
        '  return <Plan />',
        '}',
        '',
        'export const Route = {component: Pricing}',
        '',
      ].join('\n'),
    )
    await writeFile(
      join(root, 'src', 'components', 'ui', 'shelf.tsx'),
      ['function Shelf() {', '  return <aside />', '}', '', 'export const SHELF = 1', ''].join('\n'),
    )
    const resolve = (asked: {readonly specifier: string}) =>
      Effect.succeed(
        asked.specifier.startsWith(ALIAS_MARK)
          ? `${join(root, 'src', asked.specifier.slice(ALIAS_MARK.length))}.tsx`
          : null,
      )
    const modules = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        return yield* projectModules({fs, root, resolve})
      }).pipe(Effect.provide(NodeFileSystem.layer)),
    )
    const catalog = listedCatalog({
      modules,
      marks: {},
      ranking: readRanking({}),
      reading: {source: null, unseeded: NO_ROUTE_KNOWLEDGE},
      limit: LISTED,
    })
    expect(
      catalog.components.map((one) => [one.tier, one.name, one.file, one.renders]),
      'with nothing stating the routes, only the components a module exports are listed',
    ).toEqual([['app', 'Badge', 'src/components/ui/badge.tsx', 1]])
    expect(catalog.unresolved).toEqual([])

    const reading: RouteReading = {
      source: 'declared',
      declared: [{path: '/pricing', kind: 'page', file: join(root, 'src', 'routes', 'pricing.tsx')}],
    }
    const seeded = listedCatalog({modules, marks: {}, ranking: readRanking({}), reading, limit: LISTED})
    const pricing = seeded.components.find((one) => one.name === 'Pricing')
    const plan = seeded.components.find((one) => one.name === 'Plan')

    expect(seeded.seeds, 'the route names the component it declares, so the order is personalized').toEqual({
      mode: 'personalized',
      source: 'declared',
      routes: ['/pricing'],
      unseeded: null,
    })
    expect(
      seeded.components.map((one) => [one.name, one.role]),
      'the component the route renders at the top is the page, the one it builds from is a part, and a component another file declares without exporting is no part of the catalog at all',
    ).toEqual([
      ['Badge', 'part'],
      ['Plan', 'part'],
      ['Pricing', 'page'],
    ])
    expect(
      pricing,
      'a component a route declares inside itself is known and cannot be imported, and says which it is',
    ).toMatchObject({tier: 'app', file: 'src/routes/pricing.tsx', exported: null, importLine: null})
    expect(pricing?.why).toContain('src/routes/pricing.tsx')
    expect(plan, 'and a page reaching it is what it reports, not nothing').toMatchObject({
      exported: null,
      importLine: null,
      renders: 1,
      rank: {usedBy: 1, routes: 1, score: expect.any(Number)},
    })
    expect(pricing?.rank.score).toBeGreaterThan(0)
    expect(seeded.components.every((one) => (one.exported === null) === (one.why !== null))).toBe(true)
  })
})
