import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer, Result} from 'effect'
import {TestClock} from 'effect/testing'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {designErrors, type DesignError} from '../../src/errors/errors.js'
import type {FigmaApi} from '../../src/figma/figma-api.js'
import type {FigmaNodesDocument} from '../../src/figma/figma-schema.js'
import {FIGMA_REST_DOOR} from '../../src/shots/design-shots.js'
import {celLayer} from '../../src/store/cel.js'
import {FACTS_DOOR, readDesignThroughStore} from '../../src/store/design-cache.js'
import {mappingStoreLayer, StoreDb, storeDbLayer, type StoreDatabase} from '../../src/store/mapping-store.js'

describe('a design nobody owns, kept by file, node and version', () => {
  const DESIGN = {file: 'FILE', node: '1:2'}

  const ONE_READ = 1

  const TWO_READS = 2

  const named = (name: string): FigmaNodesDocument => ({
    nodes: {
      '1:2': {
        document: {
          id: '1:2',
          name,
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 100, height: 50},
          children: [],
        },
      },
    },
  })

  const refused = () => designErrors.SOURCE_UNREACHABLE({ref: `${DESIGN.file}/${DESIGN.node}: no image was asked for`})

  const metered = (live: {readonly version: string | null; readonly name: string}) => {
    const spent = {nodes: 0}
    const api: FigmaApi = {
      version: () => Effect.sync(() => live.version),
      image: () => Effect.fail(refused()),
      nodes: () =>
        Effect.sync(() => {
          spent.nodes += ONE_READ
          return {document: named(live.name), render: live.version}
        }),
    }
    return {api, spent}
  }

  const readAs = (input: {readonly api: FigmaApi; readonly project: string; readonly storage: string}) =>
    Effect.gen(function* () {
      const db = yield* StoreDb
      return yield* readDesignThroughStore({api: input.api, db, ref: DESIGN})
    }).pipe(
      Effect.provide(
        Layer.provideMerge(
          mappingStoreLayer(input.project),
          Layer.merge(storeDbLayer(join(input.storage, 'store')), celLayer),
        ),
      ),
      Effect.provide(NodeFileSystem.layer),
      Effect.scoped,
      Effect.orDie,
    )

  it('is read once for the machine, so a checkout that never read it pays no Figma read', async () => {
    const storage = tempDir('shared-design-')
    const {api, spent} = metered({version: 'v1', name: 'Card'})

    const first = await Effect.runPromise(readAs({api, project: '/repo/main', storage}))
    const afterFirst = spent.nodes
    const second = await Effect.runPromise(readAs({api, project: '/repo/branch', storage}))

    expect(first.document.nodes['1:2']?.document.name).toBe('Card')
    expect(afterFirst).toBe(ONE_READ)
    expect(second.document.nodes['1:2']?.document.name).toBe('Card')
    expect(spent.nodes).toBe(ONE_READ)
  })

  it('keeps a row per version, so a file that moved on and came back is served rather than read again', async () => {
    const storage = tempDir('versioned-design-')
    const live = {version: 'v1', name: 'Card'}
    const {api, spent} = metered(live)
    const project = '/repo/main'

    const first = await Effect.runPromise(readAs({api, project, storage}))
    live.version = 'v2'
    live.name = 'Banner'
    const moved = await Effect.runPromise(readAs({api, project, storage}))
    const afterMove = spent.nodes
    live.version = 'v1'
    live.name = 'never read again'
    const back = await Effect.runPromise(readAs({api, project, storage}))

    expect(first.document.nodes['1:2']?.document.name).toBe('Card')
    expect(moved.document.nodes['1:2']?.document.name).toBe('Banner')
    expect(afterMove).toBe(TWO_READS)
    expect(back.document.nodes['1:2']?.document.name).toBe('Card')
    expect(spent.nodes).toBe(TWO_READS)
  })
})

describe('a design the store holds at a version Figma never moved, while the file itself moved on', () => {
  const DESIGN = {file: 'FILE', node: '1:2'}

  const STILL = 'v1'

  const WAITED = 45_000

  const ONE_READ = 1

  const TWO_READS = 2

  const named = (name: string): FigmaNodesDocument => ({
    nodes: {
      '1:2': {
        document: {
          id: '1:2',
          name,
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 100, height: 50},
          children: [],
        },
      },
    },
  })

  const refused = () => designErrors.SOURCE_UNREACHABLE({ref: `${DESIGN.file}/${DESIGN.node}: no image was asked for`})

  const metered = (live: {name: string}) => {
    const spent = {nodes: 0}
    const api: FigmaApi = {
      version: () => Effect.succeed(STILL),
      image: () => Effect.fail(refused()),
      nodes: () =>
        Effect.sync(() => {
          spent.nodes += ONE_READ
          return {document: named(live.name), render: STILL}
        }),
    }
    return {api, spent}
  }

  it('is served with the age of the read it came from, and a caller that asks for it again is read from Figma and served fresh from then on', async () => {
    const live = {name: 'Card'}
    const {api, spent} = metered(live)

    const served = await Effect.runPromise(
      Effect.gen(function* readTheSameNodeTwice() {
        const db = yield* StoreDb
        const first = yield* readDesignThroughStore({api, db, ref: DESIGN})
        yield* TestClock.adjust(WAITED)
        live.name = 'Banner'
        const stale = yield* readDesignThroughStore({api, db, ref: DESIGN})
        const again = yield* readDesignThroughStore({api, db, ref: DESIGN, reread: true})
        const after = yield* readDesignThroughStore({api, db, ref: DESIGN})
        return {first, stale, again, after}
      }).pipe(
        Effect.provide(
          Layer.provideMerge(
            mappingStoreLayer('/repo/main'),
            Layer.merge(storeDbLayer(join(tempDir('reread-design-'), 'store')), celLayer),
          ),
        ),
        Effect.provide(NodeFileSystem.layer),
        Effect.provide(TestClock.layer()),
        Effect.scoped,
        Effect.orDie,
      ),
    )

    expect(served.first.served).toEqual({door: FIGMA_REST_DOOR, read: 'fresh', age: 0})
    expect(served.stale.document.nodes['1:2']?.document.name).toBe('Card')
    expect(served.stale.served).toEqual({door: FIGMA_REST_DOOR, read: 'stored', age: WAITED})
    expect(served.again.document.nodes['1:2']?.document.name).toBe('Banner')
    expect(served.again.served).toEqual({door: FIGMA_REST_DOOR, read: 'fresh', age: 0})
    expect(served.after.document.nodes['1:2']?.document.name).toBe('Banner')
    expect(served.after.served).toEqual({door: FIGMA_REST_DOOR, read: 'stored', age: 0})
    expect(spent.nodes).toBe(TWO_READS)
  })
})

describe('a reread of a design the door refuses, over a store that still holds it', () => {
  const DESIGN = {file: 'FILE', node: '1:2'}

  const STILL = 'v1'

  const WAITED = 45_000

  const RATE_LIMITED = 'Rate limit exceeded, please try again tomorrow'

  const named = (name: string): FigmaNodesDocument => ({
    nodes: {
      '1:2': {
        document: {
          id: '1:2',
          name,
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 100, height: 50},
          children: [],
        },
      },
    },
  })

  const refused = (detail: string) => designErrors.SOURCE_UNREACHABLE({ref: `${DESIGN.file}/${DESIGN.node}: ${detail}`})

  const metered = (door: {spent: boolean}) => {
    const api: FigmaApi = {
      version: () => Effect.succeed(STILL),
      image: () => Effect.fail(refused('no image was asked for')),
      nodes: () =>
        door.spent ? Effect.fail(refused(RATE_LIMITED)) : Effect.succeed({document: named('Card'), render: STILL}),
    }
    return api
  }

  const inAStore = <A>(folder: string, read: (db: StoreDatabase) => Effect.Effect<A, DesignError>) =>
    Effect.flatMap(StoreDb, read).pipe(
      Effect.provide(
        Layer.provideMerge(
          mappingStoreLayer('/repo/main'),
          Layer.merge(storeDbLayer(join(tempDir(folder), 'store')), celLayer),
        ),
      ),
      Effect.provide(NodeFileSystem.layer),
      Effect.provide(TestClock.layer()),
      Effect.scoped,
    )

  it('answers with the held design, says it is the stored one and how old, and carries the refusal that stopped the refresh, so a later read still finds the design the store never dropped', async () => {
    const door = {spent: false}
    const api = metered(door)

    const served = await Effect.runPromise(
      inAStore('refused-reread-', (db) =>
        Effect.gen(function* readThenFailToReread() {
          const first = yield* readDesignThroughStore({api, db, ref: DESIGN})
          yield* TestClock.adjust(WAITED)
          door.spent = true
          const again = yield* readDesignThroughStore({api, db, ref: DESIGN, reread: true})
          const after = yield* readDesignThroughStore({api, db, ref: DESIGN})
          return {first, again, after}
        }),
      ).pipe(Effect.orDie),
    )

    expect(served.again.document.nodes['1:2']?.document.name, 'the held design is what answered').toBe('Card')
    expect(served.again.served, 'the answer says it is the stored design and how old it is').toEqual({
      door: FIGMA_REST_DOOR,
      read: 'stored',
      age: WAITED,
    })
    expect(served.again.unreached, 'the refusal that stopped the refresh is carried verbatim').toMatchObject([
      {door: FACTS_DOOR, reason: expect.stringContaining(RATE_LIMITED)},
    ])
    expect(served.after.document.nodes['1:2']?.document.name, 'nothing the store held was dropped').toBe('Card')
  })

  it('still fails where the store holds nothing, because a reread that kept the old design and a run that has no design are different answers', async () => {
    const api = metered({spent: true})

    const asked = await Effect.runPromise(
      inAStore('refused-first-read-', (db) =>
        Effect.result(readDesignThroughStore({api, db, ref: DESIGN, reread: true})),
      ),
    )

    expect(Result.isFailure(asked), 'a door that refuses over an empty store answers with no design at all').toBe(true)
  })
})
