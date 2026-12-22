import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer, type Schema} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {componentsCatalogLayer, type ComponentStorage} from '../../src/components/components-catalog.js'
import {readRanking} from '../../src/components/ranking.js'
import {NO_ROUTE_KNOWLEDGE} from '../../src/components/route-seeds.js'
import {unseededRoutes} from '../../src/components/route-sources.js'
import {stamperLayer} from '../../src/identity/stamper.js'
import {readSrcTree, stampEdges} from '../../src/identity/trees.js'
import {KEY_ATTRIBUTE, SITE_ATTRIBUTE, type PageStamp} from '../../src/page/stamps.js'
import {ProjectComponents} from '../../src/services/components.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {Stamper} from '../../src/services/stamper.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, storeDbLayer} from '../../src/store/mapping-store.js'

describe('the identity a stamped file mints and keeps', () => {
  const LISTED = 10

  const ALIAS = '@/'

  const STAMPED = new RegExp(`${KEY_ATTRIBUTE}="(?<key>[^"]+)" ${SITE_ATTRIBUTE}="(?<site>[^"]+)"`, 'gu')

  const asPage = (code: string): readonly PageStamp[] => {
    const read = [...code.matchAll(STAMPED)].map((match) => ({
      key: match.groups?.key ?? '',
      site: match.groups?.site ?? '',
    }))
    const [top] = read
    return read.map((one, index) => ({
      node: one.key,
      key: one.key,
      site: one.site,
      list: null,
      tag: 'div',
      parent: index === 0 ? null : (top?.key ?? null),
    }))
  }

  const aliasResolve = (root: string) => (asked: {readonly specifier: string}) =>
    Effect.succeed(
      asked.specifier.startsWith(ALIAS) ? `${join(root, 'src', asked.specifier.slice(ALIAS.length))}.tsx` : null,
    )

  const heldStorage = (): ComponentStorage => {
    const held = new Map<string, Schema.Json>()
    return {
      get: (key) => Effect.sync(() => held.get(key)),
      set: (key, value) => Effect.sync(() => void held.set(key, value)),
    }
  }

  const inProject = <Value>(
    use: (input: {
      readonly stamper: Stamper
      readonly store: MappingStore
      readonly components: ProjectComponents
      readonly root: string
    }) => Effect.Effect<Value, unknown>,
  ) => {
    const root = tempDir('design-stamp-')
    const layer = stamperLayer({resolve: aliasResolve(root)}).pipe(
      Layer.provideMerge(
        Layer.merge(
          mappingStoreLayer(root),
          componentsCatalogLayer({storage: heldStorage(), ranking: readRanking({}), routes: unseededRoutes}),
        ),
      ),
      Layer.provideMerge(Layer.merge(storeDbLayer(join(root, 'store')), celLayer)),
      Layer.provide(NodeFileSystem.layer),
    )
    mkdirSync(join(root, 'src'))
    return Effect.runPromise(
      Effect.all([Stamper, MappingStore, ProjectComponents]).pipe(
        Effect.flatMap(([stamper, store, components]) => use({stamper, store, components, root})),
        Effect.provide(layer),
        Effect.scoped,
      ) as Effect.Effect<Value>,
    )
  }

  const CARD = [
    "import {Badge} from '@acme/ui'",
    "import {Price} from './price.js'",
    '',
    'export function Card({features}: {features: string[]}) {',
    '  return (',
    '    <section className="card">',
    '      <Badge tone="sale" />',
    '      <Price />',
    '      <p>Spring sale</p>',
    '      <ul>',
    '        {features.map((feature) => (',
    '          <li key={feature}>{feature}</li>',
    '        ))}',
    '      </ul>',
    '    </section>',
    '  )',
    '}',
    '',
  ].join('\n')

  const installPackage = (root: string, pkg: string, version: string): void => {
    const directory = join(root, 'node_modules', pkg)
    mkdirSync(directory, {recursive: true})
    writeFileSync(join(directory, 'package.json'), JSON.stringify({name: pkg, version}))
  }
  it('stamps every opening, component as well as host, with a key and a site that is the SRC node it joins to', async () => {
    const read = await inProject(({stamper, store, root}) =>
      Effect.gen(function* () {
        const file = join(root, 'src', 'card.tsx')
        writeFileSync(file, CARD)
        installPackage(root, '@acme/ui', '2.1.0')
        const stamped = yield* stamper.transform({code: CARD, file, root})
        const kept = yield* store.openings('src/card.tsx')
        return {stamped, kept}
      }),
    )

    const code = read.stamped?.code ?? ''
    const stamps = asPage(code)
    const src = readSrcTree({stamps, openings: read.kept === null ? [] : [read.kept], route: '/'})
    const edges = stampEdges(stamps)
    const [section, badge, price, paragraph] = stamps

    expect(stamps).toHaveLength(6)
    expect(code).toContain('data-conciv-list={feature}')
    expect(section?.site).toBe('src/card.tsx:6:5')
    expect(badge?.site).toBe('src/card.tsx:7:7')
    expect(price?.site).toBe('src/card.tsx:8:7')
    expect(paragraph?.site).toBe('src/card.tsx:9:7')
    expect(code).toMatch(/<Badge tone="sale" data-conciv-key="[^"]+" data-conciv-site="src\/card\.tsx:7:7"/u)
    expect(src.byKey['src/card.tsx:6:5']).toMatchObject({
      component: null,
      element: 'section',
      props: [{name: 'className', kind: 'text', values: []}],
      source: null,
    })
    expect(src.byKey['src/card.tsx:7:7']).toMatchObject({component: 'Badge', element: 'Badge'})
    expect(read.kept?.openings[1]).toMatchObject({
      tag: 'Badge',
      source: {specifier: '@acme/ui', pkg: '@acme/ui', version: '2.1.0'},
    })
    expect(read.kept?.openings[2]).toMatchObject({
      tag: 'Price',
      source: {specifier: './price.js', pkg: null, version: null},
    })
    expect(read.kept?.openings[0]).toMatchObject({tag: 'section', source: null})
    expect(edges).toContainEqual(
      expect.objectContaining({
        kind: 'com-src',
        left: {model: 'com', key: section?.key},
        right: {model: 'src', key: 'src/card.tsx:6:5'},
        reason: {by: 'stamp'},
      }),
    )
    expect(edges).toContainEqual(
      expect.objectContaining({
        kind: 'com-dom',
        left: {model: 'com', key: section?.key},
        right: {model: 'dom', key: section?.key},
      }),
    )
  })

  it('keeps the key of an opening an edit never touched, and mints one only for the opening the edit added', async () => {
    const edited = CARD.replace('<p>Spring sale</p>', '<p>Spring sale</p>\n      <a href="/buy">Buy</a>')
    const read = await inProject(({stamper, store, root}) =>
      Effect.gen(function* () {
        const file = join(root, 'src', 'card.tsx')
        writeFileSync(file, CARD)
        yield* stamper.transform({code: CARD, file, root})
        const before = yield* store.openings('src/card.tsx')
        writeFileSync(file, edited)
        yield* stamper.transform({code: edited, file, root})
        const after = yield* store.openings('src/card.tsx')
        return {before, after}
      }),
    )

    expect(Object.keys(read.before?.openings ?? {})).toHaveLength(6)
    expect(Object.keys(read.after?.openings ?? {})).toHaveLength(7)
    expect(read.after?.openings[0]?.key).toBe(read.before?.openings[0]?.key)
    expect(read.after?.openings[1]?.tag).toBe('Badge')
    expect(read.after?.openings[1]?.key).toBe(read.before?.openings[1]?.key)
    expect(read.after?.openings[3]?.key).toBe(read.before?.openings[3]?.key)
    expect(read.after?.openings[4]?.tag).toBe('a')
    expect(read.after?.openings[4]?.key).not.toBe(read.before?.openings[4]?.key)
  })
  it('lists what the walk read as a catalog to build from, the kit first with its version and import line, and keeps a mark on a name', async () => {
    const read = await inProject(({stamper, components, root}) =>
      Effect.gen(function* () {
        const file = join(root, 'src', 'card.tsx')
        writeFileSync(file, CARD)
        installPackage(root, '@acme/ui', '2.1.0')
        const before = yield* components.listed({limit: LISTED})
        yield* stamper.transform({code: CARD, file, root})
        const listed = yield* components.listed({limit: LISTED})
        const shown = yield* components.shown('Badge')
        yield* components.mark({name: 'Card', mark: 'prefer'})
        const preferred = yield* components.listed({limit: LISTED})
        yield* components.mark({name: 'Card', mark: null})
        const cleared = yield* components.listed({limit: LISTED})
        return {before, listed, shown, preferred, cleared}
      }),
    )

    expect(read.before).toMatchObject({components: [], rest: 0, total: 0, unresolved: []})
    expect(read.before.ranking).toEqual(readRanking({}))
    expect(read.listed.components.map((one) => one.name)).toEqual(['Badge', 'Card', 'Price'])
    expect(read.listed).toMatchObject({rest: 0, total: 3})
    expect(read.listed.components[0]).toMatchObject({
      tier: 'kit',
      pkg: '@acme/ui',
      version: '2.1.0',
      file: null,
      exported: 'Badge',
      importLine: "import {Badge} from '@acme/ui'",
      imports: 1,
      renders: 1,
      props: [{name: 'tone', kind: 'text', uses: 1}],
      mark: null,
    })
    expect(read.listed.components[1]).toMatchObject({
      tier: 'app',
      pkg: null,
      file: 'src/card.tsx',
      exported: 'Card',
      importLine: "import {Card} from 'src/card.tsx'",
      unresolved: null,
      renders: 0,
    })
    expect(read.listed.components[2]).toMatchObject({
      tier: null,
      pkg: null,
      file: null,
      unresolved: './price.js',
      importLine: "import {Price} from './price.js'",
      renders: 1,
    })
    expect(read.shown.components.map((one) => one.name)).toEqual(['Badge'])
    expect(read.shown).toMatchObject({rest: 2, total: 3})
    expect(read.preferred.components.map((one) => one.name)).toEqual(['Card', 'Badge', 'Price'])
    expect(read.preferred.components[0]?.mark).toBe('prefer')
    expect(read.cleared.components.map((one) => one.name)).toEqual(['Badge', 'Card', 'Price'])
  })

  it('counts a component imported through a project alias as a project component and carries the file it comes from', async () => {
    const page = [
      "import {Card} from '@/components/ui/card'",
      '',
      'export default function Home() {',
      '  return (',
      '    <main>',
      '      <Card title="Spring" />',
      '    </main>',
      '  )',
      '}',
      '',
    ].join('\n')
    const read = await inProject(({stamper, components, root}) =>
      Effect.gen(function* () {
        const file = join(root, 'src', 'routes', 'home.tsx')
        mkdirSync(join(root, 'src', 'routes'), {recursive: true})
        writeFileSync(file, page)
        yield* stamper.transform({code: page, file, root})
        return yield* components.listed({limit: LISTED})
      }),
    )

    expect(read.components.map((one) => [one.name, one.role])).toEqual([
      ['Card', null],
      ['Home', null],
    ])
    expect(read.seeds).toEqual({mode: 'uniform', source: null, routes: [], unseeded: NO_ROUTE_KNOWLEDGE})
    expect(read).toMatchObject({rest: 0, total: 2})
    expect(read.components[0]).toMatchObject({
      tier: 'app',
      pkg: null,
      file: 'src/components/ui/card.tsx',
      specifier: 'src/components/ui/card.tsx',
      importLine: "import {Card} from 'src/components/ui/card.tsx'",
      renders: 1,
      rank: {usedBy: 1, routes: null},
    })
    expect(read.components[1]).toMatchObject({
      tier: 'app',
      role: null,
      file: 'src/routes/home.tsx',
      rank: {routes: null},
    })
  })
  it('says which specifier it could not read as a package or a path instead of filing its components as a tier', async () => {
    const aliased = [
      "import {Badge} from '~/ui/badge'",
      '',
      'export function Panel() {',
      '  return (',
      '    <section>',
      '      <Badge tone="sale" />',
      '    </section>',
      '  )',
      '}',
      '',
    ].join('\n')
    const read = await inProject(({stamper, components, root}) =>
      Effect.gen(function* () {
        const file = join(root, 'src', 'panel.tsx')
        writeFileSync(file, aliased)
        yield* stamper.transform({code: aliased, file, root})
        return yield* components.listed({limit: LISTED})
      }),
    )

    expect(read.unresolved).toEqual([
      {
        specifier: '~/ui/badge',
        file: 'src/panel.tsx',
        reason:
          '~/ui/badge names neither a package nor a path, so the components it imports were read with no package and no file of their own',
      },
    ])
    expect(read.components.map((one) => one.name)).toEqual(['Panel', 'Badge'])
  })
})
