import {createORPCClient} from '@orpc/client'
import {describe, expect} from 'vitest'
import {test as it} from '@conciv/backend-test-utils'
import {makeRpcClient, type EngineClient} from '@conciv/client'
import {createFakeEngine} from '../../src/fakes/fake-engine.js'
import {answers, attributes, queries} from '../utils/log-table.js'

describe('the fake engine logs', () => {
  it('store the same rows and give the same answers as the engine for one table of rows, wheres, texts, windows, orders, pages, groups and attributes, rows that tie on the sort key in either order', async ({
    createEngine,
  }) => {
    const engine = await createEngine({logLevel: 'off'})
    const fake = createFakeEngine()
    const real = await answers(makeRpcClient(engine.address.apiBase, {token: engine.address.token}))
    const faked = await answers(createORPCClient<EngineClient>(fake.connection.link))
    expect(faked.rows.map((answer, index) => [queries[index], answer])).toEqual(
      real.rows.map((answer, index) => [queries[index], answer]),
    )
    expect(faked.pages).toEqual(real.pages)
    expect(faked.keys.map((answer, index) => [attributes[index], answer])).toEqual(
      real.keys.map((answer, index) => [attributes[index], answer]),
    )
  })
})
