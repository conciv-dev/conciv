import {describe, expect, test} from 'vitest'
import {E2E_SHARD_SIZING, parseTimings, planShards, readPackagePart} from '../../src/shards.ts'

describe('the CI shard plan', () => {
  test('splits a package heavier than one shard into parts, one part per shard, and keeps light packages whole', () => {
    const plan = planShards(
      [
        {name: '@internal/frontend-defaults', browser: false},
        {name: '@conciv/backend-defaults', browser: false},
        {name: '@conciv/types', browser: false},
      ],
      {'@internal/frontend-defaults': 600_000, '@conciv/backend-defaults': 20_000, '@conciv/types': 10_000},
    )
    const appParts = plan.map((shard) =>
      shard.packages.filter((entry) => entry.startsWith('@internal/frontend-defaults')),
    )

    expect(appParts.flat().toSorted()).toEqual([
      '@internal/frontend-defaults#1/4',
      '@internal/frontend-defaults#2/4',
      '@internal/frontend-defaults#3/4',
      '@internal/frontend-defaults#4/4',
    ])
    expect(appParts.every((parts) => parts.length <= 1)).toBe(true)
    expect(
      plan
        .flatMap((shard) => shard.packages)
        .filter((entry) => !entry.startsWith('@internal/frontend-defaults'))
        .toSorted(),
    ).toEqual(['@conciv/backend-defaults', '@conciv/types'])
  })

  test('never gives one shard two parts of a package, even when the package alone wants more parts than there are shards', () => {
    const plan = planShards(
      [{name: '@internal/frontend-defaults', browser: false}],
      {'@internal/frontend-defaults': 600_000},
      {
        targetMs: 100_000,
        overheadMs: 0,
        minShards: 1,
        maxShards: 3,
        bootstrapShards: 1,
        splitHeavy: true,
        browserPerShard: 2,
      },
    )

    expect(plan.map((shard) => shard.packages)).toEqual([
      ['@internal/frontend-defaults#1/3'],
      ['@internal/frontend-defaults#2/3'],
      ['@internal/frontend-defaults#3/3'],
    ])
  })

  test('keeps an e2e app whole however heavy it is, weighing a multi-project app by the sum of its playwright projects', () => {
    const plan = planShards(
      [{name: 'conciv-e2e-next', browser: false}],
      {'conciv-e2e-next': 3_000_000},
      E2E_SHARD_SIZING,
    )

    expect(plan.flatMap((shard) => shard.packages)).toEqual(['conciv-e2e-next'])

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

  test('gives no shard more than two browser suites, adds shards for them past the time-based count, and still packs node suites by time', () => {
    const browserSuites = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((letter) => `@conciv/browser-${letter}`)
    const nodeSuites = ['a', 'b', 'c', 'd'].map((letter) => `@conciv/node-${letter}`)
    const plan = planShards(
      [...browserSuites.map((name) => ({name, browser: true})), ...nodeSuites.map((name) => ({name, browser: false}))],
      Object.fromEntries([
        ...browserSuites.map((name): [string, number] => [name, 30_000]),
        ['@conciv/node-a', 100_000],
        ['@conciv/node-b', 80_000],
        ['@conciv/node-c', 20_000],
        ['@conciv/node-d', 10_000],
      ]),
    )

    expect(plan).toHaveLength(4)
    const browserCounts = plan.map((shard) => shard.packages.filter((name) => browserSuites.includes(name)).length)
    expect(browserCounts.every((count) => count <= 2)).toBe(true)
    expect(browserCounts.reduce((sum, count) => sum + count, 0)).toBe(browserSuites.length)
    expect(plan.map((shard) => shard.packages.filter((name) => nodeSuites.includes(name)))).toEqual([
      ['@conciv/node-a'],
      ['@conciv/node-b'],
      ['@conciv/node-c'],
      ['@conciv/node-d'],
    ])
  })

  test('refuses a plan whose browser suites cannot fit two to a shard within the shard limit', () => {
    const browserSuites = Array.from({length: 17}, (_, index) => ({
      name: `@conciv/browser-${index}`,
      browser: true,
    }))

    expect(() => planShards(browserSuites, {})).toThrow(
      '17 browser suites need 9 shards at 2 per shard, over the limit of 8',
    )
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
