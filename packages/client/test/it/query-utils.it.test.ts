import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {describe, expect, test} from 'vitest'
import {z} from 'zod'

describe('the engine query utils outside a test runner', () => {
  test('a first load that takes 350ms waits for the loader minimum, a refetch of data already shown does not, and a mutation does', async () => {
    const script = fileURLToPath(new URL('../fixtures/query-utils-timing.ts', import.meta.url))
    const {VITEST: _runner, ...host} = process.env
    const {stdout} = await promisify(execFile)(process.execPath, ['--import', import.meta.resolve('tsx'), script], {
      env: host,
    })
    const timings = z
      .object({firstLoad: z.number(), refetch: z.number(), mutation: z.number()})
      .parse(JSON.parse(stdout))

    expect(timings.firstLoad).toBeGreaterThanOrEqual(790)
    expect(timings.refetch).toBeLessThan(700)
    expect(timings.mutation).toBeGreaterThanOrEqual(790)
  })
})
