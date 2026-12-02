import {describe} from 'vitest'
import {z} from 'zod'
import {makeRpcClient} from '@conciv/client'
import {initContributions} from '@conciv/harness/init/registry'
import {CONCIV_SESSION_HEADER} from '@conciv/types/chat-types'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'
import {readStoredSpans} from '../utils/stored-logs.js'
import {aiErrors} from '@conciv/errors'

describe.concurrent('agent tools', () => {
  test('a capability answers, an oversized answer is truncated, a photo comes back as an image, and a direct tool is called by name', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/shelf']})

    expect(await engine.session.tool('shelf_count').call({shelf: 'poetry'})).toEqual({shelf: 'poetry', count: 3})

    const dumped = await engine.session.tool('shelf_dump').failure({})
    expect(dumped.message).toContain('the serialized result is')
    expect(dumped.message).toContain('the cap is 50000')

    expect(await engine.session.tool('shelf_photo').call({})).toContainEqual(
      expect.objectContaining({
        type: 'image',
        data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        mimeType: 'image/png',
      }),
    )

    expect(await engine.session.tool('shelf_reset').call({})).toEqual({reset: true})
  })

  test('the outside agent reads the tool description and catalog, discovers a capability, and a call with no tab fails with its declared code', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/shelf'], hubAccess: 'open'})
    const outside = engine.outside()

    const described = await outside.describe()
    expect(described.execute).toMatch(
      /^Run TypeScript in a secure sandbox wired to this project\. Every capability is an async external_\* function; call discover_tools first for their typed signatures\./,
    )
    expect(described.execute).toContain('shelf_count')
    expect(described.execute).not.toContain('shelf_reset')
    expect(described.discover).toMatch(
      /^Return the full TypeScript signature, description and declared errors of named sandbox capabilities\./,
    )

    const discovered = await outside.discover(['shelf_count'])
    expect(discovered.isError).toBeUndefined()
    expect(discovered.content).toContainEqual(
      expect.objectContaining({type: 'text', text: expect.stringContaining('Count the books on a shelf')}),
    )

    const refused = await outside.call('shelf_count', {shelf: 'poetry'})
    expect(refused.isError).toBe(true)
    expect(refused.content).toContainEqual(
      expect.objectContaining({type: 'text', text: expect.stringContaining(`"code":"${aiErrors.NO_TAB.code}"`)}),
    )
    expect(refused.content).toContainEqual(
      expect.objectContaining({
        type: 'text',
        text: expect.stringContaining(`${aiErrors.NO_TAB.code}: ${aiErrors.NO_TAB.message}`),
      }),
    )
  })

  test("a malformed session header is refused, and Claude Code's execute_typescript call during a running turn stores its code mode span under the CLI's tool use id", async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({logLevel: 'info', plugins: ['./test/fixtures/plugins/shelf']})
    const mcp = `${engine.address.apiBase}/api/mcp?conciv_auth_token=${engine.address.token}`

    const refused = await fetch(mcp, {
      method: 'POST',
      headers: {[CONCIV_SESSION_HEADER]: 'bad', 'content-type': 'application/json'},
      body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/list'}),
    })
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({message: 'invalid session id (must be ours)'})

    const toolUseKey = z.string().parse(initContributions.claude.hub?.toolCallIdMetaKey)
    await engine.reply(TestLLM.text('done'))
    const gate = await engine.gate()
    const sent = engine.session.send('Count the poetry shelf')
    await gate.started
    const called = await fetch(mcp, {
      method: 'POST',
      headers: {
        [CONCIV_SESSION_HEADER]: engine.session.id,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'execute_typescript',
          arguments: {typescriptCode: "return await external_shelf_count({shelf: 'poetry'})"},
          _meta: {[toolUseKey]: 'toolu_1'},
        },
      }),
    })
    expect(called.status).toBe(200)
    expect(await called.text()).toContain('poetry')
    await gate.release()
    await sent
    await engine.restart()

    const spans = await readStoredSpans(makeRpcClient(engine.address.apiBase, {token: engine.address.token}))
    expect(spans.filter((span) => span.name === 'CodeMode.execute').map((span) => span.toolCallId)).toEqual(['toolu_1'])
  })
})
