import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {designErrors} from '../../src/errors/errors.js'
import type {FigmaApi} from '../../src/figma/figma-api.js'
import {mcpDesignSource} from '../../src/figma/mcp-design-source.js'
import {FACTS_DOOR, readDesignThroughStore, readFilledDesign} from '../../src/store/design-cache.js'
import {StoreDb, storeDbLayer, type StoreDatabase} from '../../src/store/mapping-store.js'
import {buttonRef, silentContextMcp} from '../utils/figma-mcp.js'

describe('the design read comes back without the facts the code tool would have supplied', () => {
  const LABEL = '2423:2758'

  const GAP = 8

  const SIDE = 24

  const LIVE_WIDTH = 122

  const LIVE_HEIGHT = 48

  const ANOTHER_SIZE = 999

  const STORED = {
    nodes: {
      '2423:2754': {
        document: {
          id: '2423:2754',
          name: 'Stored over REST',
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: ANOTHER_SIZE, height: ANOTHER_SIZE},
          layoutSizingHorizontal: 'FILL',
          layoutSizingVertical: 'FILL',
          constraints: {horizontal: 'LEFT_RIGHT', vertical: 'TOP'},
          fills: [{type: 'SOLID', color: {r: 0, g: 0, b: 0, a: 1}}],
          layoutMode: 'HORIZONTAL',
          itemSpacing: GAP,
          paddingLeft: SIDE,
          paddingRight: SIDE,
          primaryAxisAlignItems: 'CENTER',
          counterAxisAlignItems: 'CENTER',
          children: [
            {
              id: LABEL,
              name: 'Label',
              type: 'TEXT',
              absoluteBoundingBox: {x: 24, y: 17, width: 74, height: 14},
              characters: 'Button CTA',
              style: {fontFamily: 'Inter', fontSize: 14, fontWeight: 400, lineHeightPx: 20},
              fills: [{type: 'SOLID', color: {r: 1, g: 1, b: 1, a: 1}}],
              children: [],
            },
          ],
        },
      },
    },
  }

  const storing: FigmaApi = {
    version: () => Effect.succeed('v1'),
    nodes: () => Effect.succeed({document: STORED, render: 'r1'}),
    image: (ref) => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: `${ref.file}/${ref.node}: no image`})),
  }

  const thinRead = mcpDesignSource(silentContextMcp()).read({ref: buttonRef})

  const inStore = (directory: string) =>
    Effect.provide(storeDbLayer(join(tempDir(directory), 'store')).pipe(Layer.provide(NodeFileSystem.layer)))

  const filled = (db: StoreDatabase) => Effect.flatMap(thinRead, (tree) => readFilledDesign({db, ref: buttonRef, tree}))

  it('takes those facts from the design the store already holds, keeps what the read did supply, and says in the answer where they came from', async () => {
    const tree = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* StoreDb
        yield* readDesignThroughStore({api: storing, db, ref: buttonRef})
        return yield* filled(db)
      }).pipe(inStore('design-stored-facts-'), Effect.scoped, Effect.orDie),
    )

    expect(
      tree.unread?.map((said) => said.how),
      'the facts the store stood in for are no longer unread, and the facts this door never carries still are',
    ).toEqual(['uncarried'])
    expect(tree.root.fills).not.toEqual([])
    expect(tree.root.autoLayout).toMatchObject({axis: 'row', gap: GAP, padding: {left: SIDE, right: SIDE}})
    expect(tree.byKey[LABEL]?.text?.content).toBe('Button CTA')

    expect(tree.root.name).not.toBe('Stored over REST')
    expect(tree.root.kind).toBe('component')
    expect(tree.root.box).toEqual({x: 0, y: 0, w: LIVE_WIDTH, h: LIVE_HEIGHT})
    expect(
      tree.root.sizing,
      'this door answered no class names at all, so it wrote no growth word either, which is a growth unread and not a design that states none',
    ).toBeNull()
    expect(tree.root.constraints).toBeNull()
    expect(tree.root.variants).toEqual({Style: 'Default', Size: 'Extra Large', State: 'Default', Shape: 'Round'})
    expect(tree.root.variables).toEqual({})

    expect(tree.unreached).toMatchObject([{door: FACTS_DOOR, reason: expect.stringContaining('get_design_context')}])
    expect(tree.unreached?.[0]?.reason).toContain('the store already held supplied text, fills, autoLayout')
  })

  it('leaves those facts unread with their reason when the store holds no design for that file and node', async () => {
    const tree = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* StoreDb
        return yield* filled(db)
      }).pipe(inStore('design-no-stored-facts-'), Effect.scoped, Effect.orDie),
    )

    expect(tree.unread?.map((said) => said.how)).toEqual(['uncarried', 'refused'])
    expect(tree.unread?.[1]?.facts).toEqual(['text', 'fills', 'autoLayout'])
    expect(tree.unread?.[1]?.reason).toContain('get_design_context')
    expect(tree.root.fills).toEqual([])
    expect(tree.root.autoLayout).toBeNull()
    expect(tree.byKey[LABEL]?.text).toBeNull()
    expect(tree.unreached ?? []).toEqual([])
  })
})
