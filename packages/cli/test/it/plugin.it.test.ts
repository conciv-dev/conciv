import {describe, expect} from 'vitest'
import {test as it} from '@conciv/backend-test-utils'
import {cli} from '../utils/cli.js'

describe('plugin call', () => {
  it("the output prints, bad JSON sends nothing, a failing method prints its code, type and data, and a tool's own 5xx error keeps its fix and is not blamed on the caller, on either plugin flavour", async ({
    createEngine,
  }) => {
    const engine = await createEngine({
      plugins: ['./test/fixtures/plugins/plant-shelf', './test/fixtures/plugins/fern-bench'],
    })

    const counted = await cli(['plugin', 'call', 'plant-shelf', 'count', '--data', '{"plant": "fern"}'], {engine})
    expect(counted.exitCode).toBe(0)
    expect(JSON.parse(counted.stdout)).toEqual({ok: true, data: {plant: 'fern', count: 1}})

    const refused = await cli(['plugin', 'call', 'plant-shelf', 'sell', '--data', '{plant: fern}'], {engine})
    expect(refused.exitCode).toBe(1)
    expect(JSON.parse(refused.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'user',
        message: '--data is not JSON: {plant: fern}',
        hint: "pass the method's input as JSON, for example --data '{}'",
      },
    })
    expect(await engine.rpc.call('plant-shelf', 'count', {plant: 'fern'})).toEqual({plant: 'fern', count: 1})

    const sold = await cli(['plugin', 'call', 'plant-shelf', 'sell', '-d', '{"plant": "fern"}'], {engine})
    expect(JSON.parse(sold.stdout)).toEqual({ok: true, data: {plant: 'fern', count: 0}})

    const soldOut = await cli(['plugin', 'call', 'plant-shelf', 'sell', '-d', '{"plant": "fern"}'], {engine})
    expect(soldOut.exitCode).toBe(1)
    expect(JSON.parse(soldOut.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'user',
        message: 'fern is sold out',
        hint: "read the plugin's error type and message and change the call to match",
        code: 'PLUGIN_RPC',
        type: 'sold-out',
        data: {plant: 'fern'},
      },
    })

    const wilted = await cli(['tools', 'shelf', 'wilt', 'fern'], {engine})
    expect(wilted.exitCode).toBe(1)
    expect(JSON.parse(wilted.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'unexpected',
        message: 'the shelf wilted the plant',
        hint: 'Report this with the message above. Do not retry the call.',
        code: 'HANDLER_ERROR',
      },
    })

    const cracked = await cli(['tools', 'bench', 'crack', 'fern'], {engine})
    expect(cracked.exitCode).toBe(1)
    expect(JSON.parse(cracked.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'unexpected',
        message: 'the bench cracked under the plant',
        hint: 'Report this with the message above. Do not retry the call.',
        code: 'HANDLER_ERROR',
      },
    })
  })
})
