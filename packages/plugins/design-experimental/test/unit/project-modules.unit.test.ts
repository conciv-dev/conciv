import {tempDir} from '@internal/vitest-config/temp-dir'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, FileSystem} from 'effect'
import {mkdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {projectModules} from '../../src/components/project-modules.js'
import {listedCatalog} from '../../src/components/rank.js'
import {readRanking} from '../../src/components/ranking.js'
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
        'function Pricing() {',
        "  return <Badge tone='loud' />",
        '}',
        '',
        'export const Route = {component: Pricing}',
        '',
      ].join('\n'),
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
    expect(catalog.components.map((one) => [one.tier, one.name, one.file, one.renders])).toEqual([
      ['app', 'Badge', 'src/components/ui/badge.tsx', 1],
    ])
    expect(catalog.unresolved).toEqual([])
  })
})
