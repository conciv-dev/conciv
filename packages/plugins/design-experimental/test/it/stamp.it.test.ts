import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {stamperLayer} from '../../src/identity/stamper.js'
import {readSrcTree, stampEdges} from '../../src/identity/trees.js'
import {KEY_ATTRIBUTE, SITE_ATTRIBUTE, type PageStamp} from '../../src/page/stamps.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {Stamper} from '../../src/services/stamper.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, storeDbLayer} from '../../src/store/mapping-store.js'

describe('the identity a stamped file mints and keeps', () => {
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

  const inProject = <Value>(
    use: (input: {
      readonly stamper: Stamper
      readonly store: MappingStore
      readonly root: string
    }) => Effect.Effect<Value, unknown>,
  ) => {
    const root = tempDir('design-stamp-')
    const layer = stamperLayer.pipe(
      Layer.provideMerge(mappingStoreLayer(root)),
      Layer.provideMerge(Layer.merge(storeDbLayer(join(root, 'store')), celLayer)),
      Layer.provide(NodeFileSystem.layer),
    )
    mkdirSync(join(root, 'src'))
    return Effect.runPromise(
      Effect.all([Stamper, MappingStore]).pipe(
        Effect.flatMap(([stamper, store]) => use({stamper, store, root})),
        Effect.provide(layer),
        Effect.scoped,
      ) as Effect.Effect<Value>,
    )
  }

  const CARD = [
    'export function Card({features}: {features: string[]}) {',
    '  return (',
    '    <section className="card">',
    '      <Badge>Spring sale</Badge>',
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
    'export function Badge(props: {children: unknown}) {',
    '  return <span className="badge" {...props} />',
    '}',
    '',
  ].join('\n')
  it('stamps every opening, component as well as host, with a key and a site that is the SRC node it joins to', async () => {
    const read = await inProject(({stamper, store, root}) =>
      Effect.gen(function* () {
        const file = join(root, 'src', 'card.tsx')
        writeFileSync(file, CARD)
        const stamped = yield* stamper.transform({code: CARD, file, root})
        const kept = yield* store.openings('src/card.tsx')
        return {stamped, kept}
      }),
    )

    const code = read.stamped?.code ?? ''
    const stamps = asPage(code)
    const src = readSrcTree({stamps, openings: read.kept === null ? [] : [read.kept], route: '/'})
    const edges = stampEdges(stamps)
    const [section, badge, paragraph] = stamps

    expect(stamps).toHaveLength(6)
    expect(code).toContain('data-conciv-list={feature}')
    expect(section?.site).toBe('src/card.tsx:3:5')
    expect(badge?.site).toBe('src/card.tsx:4:7')
    expect(paragraph?.site).toBe('src/card.tsx:5:7')
    expect(code).toMatch(/<Badge data-conciv-key="[^"]+" data-conciv-site="src\/card\.tsx:4:7">/u)
    expect(code).toMatch(/<span className="badge" \{\.\.\.props\} data-conciv-key="/u)
    expect(src.byKey['src/card.tsx:3:5']).toMatchObject({
      component: 'section',
      props: [{name: 'className', kind: 'text', values: []}],
    })
    expect(src.byKey['src/card.tsx:4:7']).toMatchObject({component: 'Badge'})
    expect(src.byKey['src/card.tsx:3:5']?.children.map((child) => child.component)).toEqual([
      'Badge',
      'p',
      'ul',
      'li',
      'span',
    ])
    expect(edges).toContainEqual(
      expect.objectContaining({
        kind: 'com-src',
        left: {model: 'com', key: section?.key},
        right: {model: 'src', key: 'src/card.tsx:3:5'},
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
    expect(read.after?.openings[2]?.key).toBe(read.before?.openings[2]?.key)
    expect(read.after?.openings[3]?.tag).toBe('a')
    expect(read.after?.openings[3]?.key).not.toBe(read.before?.openings[2]?.key)
  })
})
