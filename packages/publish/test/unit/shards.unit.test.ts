import {describe, expect, test} from 'vitest'
import {E2E_SHARD_SIZING, parseTimings, planShards, readPackagePart} from '../../src/shards.ts'

describe('the CI shard plan', () => {
  test('splits a package heavier than one shard into parts, one part per shard, and keeps light packages whole', () => {
    const plan = planShards({
      packages: [{name: '@internal/frontend-defaults'}, {name: '@conciv/backend-defaults'}, {name: '@conciv/types'}],
      timings: {'@internal/frontend-defaults': 600_000, '@conciv/backend-defaults': 20_000, '@conciv/types': 10_000},
      warn: () => {},
    })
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
    const plan = planShards({
      packages: [{name: '@internal/frontend-defaults'}],
      timings: {'@internal/frontend-defaults': 600_000},
      warn: () => {},
      sizing: {
        targetMs: 100_000,
        overheadMs: 0,
        minShards: 1,
        maxShards: 3,
        bootstrapShards: 1,
        splitHeavy: true,
      },
    })

    expect(plan.map((shard) => shard.packages)).toEqual([
      ['@internal/frontend-defaults#1/3'],
      ['@internal/frontend-defaults#2/3'],
      ['@internal/frontend-defaults#3/3'],
    ])
  })

  test('keeps an e2e app whole however heavy it is, weighing a multi-project app by the sum of its playwright projects', () => {
    const plan = planShards({
      packages: [{name: 'conciv-e2e-next'}],
      timings: {'conciv-e2e-next': 3_000_000},
      warn: () => {},
      sizing: E2E_SHARD_SIZING,
    })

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

  test('packs any number of browser suites by time within the shard limit, warning once when time wants more shards', () => {
    for (const {count, expectedWarning} of [
      {count: 17, expectedWarning: '1700s of suites want 12 shards of 150s; capped at 8, each shard plans about 213s'},
      {count: 40, expectedWarning: '4000s of suites want 27 shards of 150s; capped at 8, each shard plans about 500s'},
    ]) {
      const suites = Array.from({length: count}, (_, index) => `@conciv/browser-${index}`)
      const warnings: string[] = []
      const plan = planShards({
        packages: suites.map((name) => ({name})),
        timings: Object.fromEntries(suites.map((name): [string, number] => [name, 100_000])),
        warn: (line) => warnings.push(line),
      })

      expect(plan).toHaveLength(8)
      expect(plan.flatMap((shard) => shard.packages).toSorted()).toEqual(suites.toSorted())
      expect(warnings).toEqual([expectedWarning])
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
