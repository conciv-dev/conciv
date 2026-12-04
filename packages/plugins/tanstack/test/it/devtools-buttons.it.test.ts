import {describe, expect} from 'vitest'
import {test} from '@conciv/backend-test-utils'

describe('the engine keeps the devtools button choices per project', () => {
  test('the choices start untouched, a write bumps the revision and tells every tab, a bad choice is refused, and the choices outlive a restart', async ({
    createEngine,
  }) => {
    const engine = await createEngine({plugins: [['@conciv/plugin-tanstack', {bundlerWaitMs: 1}]]})

    expect(await engine.rpc.call('experimental.tanstack', 'devtoolsButtons')).toEqual({
      buttons: {router: 'untouched', query: 'untouched', unified: 'untouched'},
      revision: 0,
    })
    const writer = crypto.randomUUID()
    const chosen = {router: 'hidden', query: 'visible', unified: 'untouched'}
    const changed = await engine.event('rpc.experimental.tanstack.devtoolsButtons', {data: {revision: 1}})
    expect(
      await engine.rpc.call('experimental.tanstack', 'setDevtoolsButtons', {buttons: chosen, writer, write: 1}),
    ).toEqual({buttons: chosen, revision: 1})
    expect((await changed.arrived).data).toEqual({buttons: chosen, revision: 1, writer, write: 1})
    expect(
      await engine.rpc.failure('experimental.tanstack', 'setDevtoolsButtons', {
        buttons: {...chosen, router: 'gone'},
        writer,
        write: 2,
      }),
    ).toMatchObject({type: 'rpc.invalid_input'})
    await engine.restart()
    expect(await engine.rpc.call('experimental.tanstack', 'devtoolsButtons')).toEqual({buttons: chosen, revision: 1})
  })
})
