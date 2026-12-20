import {describe, expect, test} from 'vitest'
import {E2E_SHARD_SIZING, parseTimings, planShards, readPackagePart} from '../../src/shards.ts'

describe('the CI shard plan', () => {
  test('packs onto eight shards, splitting each suite heavier than the even share into parts, one part per shard', () => {
    const plan = planShards({
      packages: [{name: '@internal/frontend-defaults'}, {name: '@conciv/backend-defaults'}, {name: '@conciv/types'}],
      timings: {'@internal/frontend-defaults': 600_000, '@conciv/backend-defaults': 300_000, '@conciv/types': 100_000},
    })

    const partsIn = (owner: string) =>
      plan.map((shard) => shard.packages.filter((entry) => readPackagePart(entry).name === owner))

    expect(plan).toHaveLength(8)
    const appParts = partsIn('@internal/frontend-defaults')
    expect(appParts.flat().toSorted()).toEqual([
      '@internal/frontend-defaults#1/5',
      '@internal/frontend-defaults#2/5',
      '@internal/frontend-defaults#3/5',
      '@internal/frontend-defaults#4/5',
      '@internal/frontend-defaults#5/5',
    ])
    expect(appParts.every((parts) => parts.length <= 1)).toBe(true)
    const backendParts = partsIn('@conciv/backend-defaults')
    expect(backendParts.flat().toSorted()).toEqual([
      '@conciv/backend-defaults#1/3',
      '@conciv/backend-defaults#2/3',
      '@conciv/backend-defaults#3/3',
    ])
    expect(backendParts.every((parts) => parts.length <= 1)).toBe(true)
    expect(partsIn('@conciv/types').flat()).toEqual(['@conciv/types'])
  })

  test('never splits a package into more parts than it has test files', () => {
    const plan = planShards({
      packages: [{name: '@conciv/plugin-viewport'}, {name: '@conciv/types'}],
      timings: {'@conciv/plugin-viewport': 600_000, '@conciv/types': 10_000},
      testFiles: {'@conciv/plugin-viewport': 4},
    })

    const parts = plan.flatMap((shard) =>
      shard.packages.filter((entry) => readPackagePart(entry).name === '@conciv/plugin-viewport'),
    )
    expect(parts.toSorted()).toEqual([
      '@conciv/plugin-viewport#1/4',
      '@conciv/plugin-viewport#2/4',
      '@conciv/plugin-viewport#3/4',
      '@conciv/plugin-viewport#4/4',
    ])
  })

  test('splits a lone package into one part per shard', () => {
    const plan = planShards({
      packages: [{name: '@internal/frontend-defaults'}],
      timings: {'@internal/frontend-defaults': 600_000},
      sizing: {shardCount: 3, overheadMs: 0, splitHeavy: true},
    })

    expect(plan.map((shard) => shard.packages)).toEqual([
      ['@internal/frontend-defaults#1/3'],
      ['@internal/frontend-defaults#2/3'],
      ['@internal/frontend-defaults#3/3'],
    ])
  })

  test('keeps e2e apps whole on at most five shards, fewer only for fewer apps, weighing a multi-project app by the sum of its playwright projects', () => {
    const heavy = planShards({
      packages: [{name: 'conciv-e2e-next'}],
      timings: {'conciv-e2e-next': 3_000_000},
      sizing: E2E_SHARD_SIZING,
    })
    expect(heavy.map((shard) => shard.packages)).toEqual([['conciv-e2e-next']])

    const apps = Array.from({length: 7}, (_, index) => ({name: `conciv-e2e-${index}`}))
    expect(planShards({packages: apps.slice(0, 3), timings: {}, sizing: E2E_SHARD_SIZING})).toHaveLength(3)
    const many = planShards({packages: apps, timings: {}, sizing: E2E_SHARD_SIZING})
    expect(many).toHaveLength(5)
    expect(many.flatMap((shard) => shard.packages).toSorted()).toEqual(apps.map(({name}) => name).toSorted())

    const timings = parseTimings(
      JSON.stringify({
        'conciv-e2e-vite-react (chromium)': 100_000,
        'conciv-e2e-vite-react (firefox-storage-refused)': 13_000,
        'conciv-e2e-astro': 7_000,
        'conciv-e2e-init': -1,
      }),
    )
    expect(timings).toEqual({'conciv-e2e-vite-react': 113_000, 'conciv-e2e-astro': 7_000})
  })

  test('packs any number of browser suites onto the eight shards without throwing', () => {
    for (const count of [17, 40]) {
      const suites = Array.from({length: count}, (_, index) => `@conciv/browser-${index}`)
      const plan = planShards({
        packages: suites.map((name) => ({name})),
        timings: Object.fromEntries(suites.map((name): [string, number] => [name, 100_000])),
      })

      expect(plan).toHaveLength(8)
      expect(plan.flatMap((shard) => shard.packages).toSorted()).toEqual(suites.toSorted())
    }
  })

  test('reads a planned entry as a part only when it ends in index/count, and anything else as the whole package', () => {
    expect(readPackagePart('@internal/frontend-defaults#2/4')).toEqual({
      name: '@internal/frontend-defaults',
      part: {index: 2, count: 4},
    })
    expect(readPackagePart('@internal/frontend-defaults')).toEqual({name: '@internal/frontend-defaults', part: null})
    expect(readPackagePart('@internal/frontend-defaults#x')).toEqual({name: '@internal/frontend-defaults', part: null})
  })
})
