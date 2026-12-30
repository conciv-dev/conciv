import {join} from 'node:path'
import {promisify} from 'node:util'
import {describe, expect} from 'vitest'
import {TestLLM} from '../utils/engine.js'
import {execFile} from 'node:child_process'
import {test} from '../utils/engine-test.js'
import {makeRpcClient} from '@conciv/client'
import {mkdirSync, symlinkSync} from 'node:fs'
import {browserClient} from '@internal/engine-kit'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {CONTEXT_OVERFLOW_CODE} from '@conciv/types/chat-event-types'

describe('start', () => {
  test('a malformed access token is refused at start, a started engine answers its token on http and the socket only, keeps the logs at error with redaction off by default, follows the logLevel and logRedact settings saved for all projects live over the config, masks an email a caller sent while keeping a Vite dep path intact, stores a widget event only at the level of the engine, each as its own row, masking an email in a path while keeping a pnpm store path intact, keeps the Effect logs of a plugin only at the level and masked with no line below the level inside a kept event, reads the saved settings from the settings file before it logs so every line stored after a restart is masked from the first, stores one row for every MCP request at debug, each naming the method and the tool it carried, and no row for an MCP request that logged nothing once the level is above that line (its answer streamed), lets a project value override, lets CONCIV_LOG_LEVEL and CONCIV_LOG_REDACT beat the settings and the config, and fails to start with a config error naming a CONCIV_LOG_LEVEL or CONCIV_LOG_REDACT that does not decode', async ({
    createEngine,
  }) => {
    await expect(createEngine({}, {port: 'connect', token: 'not-a-uuid'})).rejects.toThrow(
      'conciv: accessToken must be a UUID pairing token',
    )

    const engine = await createEngine()
    const {apiBase, token} = engine.address
    await expect((await makeRpcClient(apiBase, {token}).meta.harnesses()).next()).resolves.toMatchObject({
      value: {harnesses: expect.any(Array)},
    })
    expect(await makeRpcClient(apiBase, {token}).auth.issueCode()).toEqual({
      code: expect.any(String),
      expiresAt: expect.any(Number),
    })
    const socket = browserClient(apiBase, {token})
    try {
      await expect((await socket.rpc.meta.harnesses()).next()).resolves.toMatchObject({
        value: {harnesses: expect.any(Array)},
      })
      expect(await socket.rpc.auth.issueCode()).toEqual({code: expect.any(String), expiresAt: expect.any(Number)})
    } finally {
      socket.close()
    }
    const legacyPath = await fetch(new URL(`/t/${token}/rpc/meta/harnesses`, apiBase), {method: 'POST'})
    expect(legacyPath.status).toBe(401)
    const bearer = await fetch(new URL('/rpc/meta/harnesses', apiBase), {
      method: 'POST',
      headers: {authorization: `Bearer ${token}`},
    })
    expect(bearer.status).toBe(401)
    const readLevels = async (rpc: ReturnType<typeof makeRpcClient>) => {
      const levels = await rpc.logs.level()
      const first = await levels.next()
      await levels.return()
      return first.value
    }
    expect(await readLevels(makeRpcClient(apiBase, {token}))).toEqual({
      level: 'error',
      redact: false,
      from: {level: 'default', redact: 'default'},
      config: {},
      dropped: 0,
    })

    const project = join(tempDir('conciv-start-'), 'ada@example.com')
    mkdirSync(project)
    const linkedPlugin = join(project, 'greeter-effect')
    symlinkSync(join(import.meta.dirname, '../fixtures/plugins/greeter-effect'), linkedPlugin)
    const logged = await createEngine(
      {logLevel: 'info', plugins: [linkedPlugin]},
      {fs: {filewatcher: true}, directory: project},
    )
    const before = makeRpcClient(logged.address.apiBase, {token: logged.address.token})
    expect(await readLevels(before)).toMatchObject({level: 'info', from: {level: 'config'}, config: {level: 'info'}})
    await before.logs.write({
      events: [
        {
          level: 'debug',
          timestamp: '2026-01-01T00:00:00.000Z',
          service: 'conciv-widget',
          fields: {message: 'tool card closed'},
        },
      ],
    })
    expect((await before.logs.query({text: 'tool card closed', limit: 10})).events).toEqual([])
    await logged.setting({scope: 'global', namespace: 'conciv', key: 'logLevel', value: 'debug'})
    await logged.setting({scope: 'global', namespace: 'conciv', key: 'logRedact', value: true})
    await expect
      .poll(() => readLevels(before))
      .toEqual({
        level: 'debug',
        redact: true,
        from: {level: 'global', redact: 'global'},
        config: {level: 'info'},
        dropped: 0,
      })
    const depPath = '/Users/me/app/node_modules/.vite/deps/@conciv_it_n_@conciv_protocol_n_@conciv_types.js'
    const reporting = makeRpcClient(logged.address.apiBase, {
      token: logged.address.token,
      headers: {'x-request-id': `reported by ada@example.com in ${depPath}`},
    })
    await reporting.logs.query({text: 'nothing to find', limit: 1})
    await expect
      .poll(
        async () => (await before.logs.query({text: 'rpc logs.query', where: 'source == "engine"', limit: 50})).events,
      )
      .toContainEqual(expect.objectContaining({requestId: `reported by [REDACTED] in ${depPath}`}))
    expect(
      (await before.logs.query({text: 'watcher started', where: 'message == "plugins.activate"', limit: 10})).events,
    ).toContainEqual(
      expect.objectContaining({
        message: 'plugins.activate',
        data: expect.objectContaining({
          action: 'plugins.activate',
          requestLogs: expect.arrayContaining([expect.objectContaining({level: 'info', message: 'watcher started'})]),
        }),
      }),
    )
    await before.logs.write({
      events: [
        {
          level: 'debug',
          timestamp: '2026-01-01T00:00:00.000Z',
          service: 'conciv-widget',
          fields: {message: 'tool card opened', toolCallId: 'call-widget-1'},
        },
        {
          level: 'warn',
          timestamp: '2026-01-01T00:00:01.000Z',
          service: 'conciv-widget',
          fields: {
            message: 'page fetch failed',
            url: 'https://example.test/widget-page',
            reporter: 'ada@example.com',
            cwd: '/Users/ada@example.com/app',
            store: '/app/node_modules/.pnpm/evlog@2.39.0_@orpc+server@2.0.0/node_modules/@types+node@26.6.6',
          },
        },
      ],
    })
    const widgetRows = (await before.logs.query({where: 'source == "client"', limit: 10})).events
    expect(widgetRows).toHaveLength(2)
    expect(widgetRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: 'client',
          level: 'debug',
          message: 'tool card opened',
          data: {toolCallId: 'call-widget-1'},
        }),
        expect.objectContaining({
          source: 'client',
          level: 'warn',
          message: 'page fetch failed',
          data: {
            url: 'https://example.test/widget-page',
            reporter: '[REDACTED]',
            cwd: '/Users/[REDACTED]/app',
            store: '/app/node_modules/.pnpm/evlog@2.39.0_@orpc+server@2.0.0/node_modules/@types+node@26.6.6',
          },
        }),
      ]),
    )
    expect((await before.logs.query({text: 'rpc logs.write', where: 'source == "engine"', limit: 10})).events).toEqual(
      [],
    )

    const restartedAt = new Date().toISOString()
    await logged.restart()
    const after = makeRpcClient(logged.address.apiBase, {token: logged.address.token})
    expect(await readLevels(after)).toMatchObject({
      level: 'debug',
      redact: true,
      from: {level: 'global', redact: 'global'},
    })
    const sinceRestart = (await after.logs.query({since: restartedAt, where: 'source == "engine"', limit: 500})).events
    const started = sinceRestart.find((row) => JSON.stringify(row.data).includes('conciv: the engine started'))
    expect(started).toMatchObject({
      message: 'engine.start',
      data: {
        action: 'engine.start',
        requestLogs: expect.arrayContaining([expect.objectContaining({message: 'conciv: the engine started'})]),
      },
    })
    expect(JSON.stringify(started)).toContain('[REDACTED]')
    expect(JSON.stringify(sinceRestart)).not.toContain('ada@example.com')
    const atDebug = new Date().toISOString()
    const greetedAtDebug = expect.objectContaining({
      data: expect.objectContaining({
        mcp: {method: 'tools/call', tool: 'execute_typescript'},
        requestLogs: expect.arrayContaining([
          expect.objectContaining({level: 'debug', message: 'greeter-effect is about to greet'}),
        ]),
      }),
    })
    const greetsAtDebug = await after.logs.tail({where: 'message == "mcp.request" && has(data.mcp.tool)'})
    const greetedAtDebugLogged = greetsAtDebug.next()
    await logged.session.tool('greet_effect').call({name: 'grace'})
    expect((await greetedAtDebugLogged).value).toEqual(greetedAtDebug)
    await greetsAtDebug.return()
    const mcpAtDebug = (await after.logs.query({where: 'message == "mcp.request"', since: atDebug, limit: 50})).events
    expect(mcpAtDebug).toContainEqual(greetedAtDebug)
    expect(mcpAtDebug.map((row) => row.data?.['mcp'])).toEqual(
      expect.arrayContaining([
        {method: 'tools/call', tool: 'execute_typescript'},
        {method: 'tools/list'},
        {method: 'notifications/initialized', notification: true},
        {method: 'initialize'},
      ]),
    )
    await logged.setting({scope: 'project', namespace: 'conciv', key: 'logLevel', value: 'warn'})
    await expect
      .poll(() => readLevels(after))
      .toMatchObject({level: 'warn', redact: true, from: {level: 'project', redact: 'global'}})
    const atWarn = new Date().toISOString()
    const greetedAtWarn = expect.objectContaining({
      level: 'warn',
      message: 'mcp.request',
      data: expect.objectContaining({
        action: 'mcp.request',
        name: '[REDACTED]',
        requestLogs: expect.arrayContaining([
          expect.objectContaining({level: 'warn', message: 'greeter-effect greeted'}),
        ]),
      }),
    })
    const greetsAtWarn = await after.logs.tail({where: 'message == "mcp.request"'})
    const greetedAtWarnLogged = greetsAtWarn.next()
    await logged.session.tool('greet_effect').call({name: 'ada@example.com'})
    expect((await greetedAtWarnLogged).value).toEqual(greetedAtWarn)
    await greetsAtWarn.return()
    const keptAtWarn = (await after.logs.query({text: 'greeter-effect', since: atWarn, limit: 10})).events
    expect(keptAtWarn).toEqual([greetedAtWarn])
    expect((await after.logs.query({where: 'message == "mcp.request"', since: atWarn, limit: 10})).events).toEqual([
      greetedAtWarn,
    ])
    expect(JSON.stringify(keptAtWarn)).not.toContain('greeter-effect is about to greet')
    expect(JSON.stringify(keptAtWarn)).not.toMatch(/"level":"(?:trace|debug|info)"/)

    const pinned = await createEngine(
      {logLevel: 'info', logRedact: true},
      {env: {CONCIV_LOG_LEVEL: 'warn', CONCIV_LOG_REDACT: 'off'}},
    )
    const pinnedRpc = makeRpcClient(pinned.address.apiBase, {token: pinned.address.token})
    await pinned.setting({scope: 'project', namespace: 'conciv', key: 'logLevel', value: 'debug'})
    await pinned.setting({scope: 'global', namespace: 'conciv', key: 'logRedact', value: true})
    expect(await readLevels(pinnedRpc)).toEqual({
      level: 'warn',
      redact: false,
      from: {level: 'env', redact: 'env'},
      config: {level: 'info', redact: true},
      dropped: 0,
    })

    await expect(createEngine({}, {env: {CONCIV_LOG_LEVEL: 'verbose'}})).rejects.toThrow(/CONCIV_LOG_LEVEL/)
    await expect(createEngine({}, {env: {CONCIV_LOG_REDACT: 'ture'}})).rejects.toThrow(/CONCIV_LOG_REDACT/)
  })
})
describe('the test engine kit', () => {
  const run = promisify(execFile)

  test('scripted replies run in order and carry their error code, a wait outlives a restart and matches on data, a held reply stops cleanly, reasoning stays ahead of the answer, git projects commit, a second engine shares the home, the real clock refuses clock calls, a tool name that is not an identifier is refused, and past sessions are listed and paged', async ({
    launch,
  }) => {
    const {engine: scripted} = await launch()
    await scripted.reply(TestLLM.text('First answer'), TestLLM.text('Second answer'))
    await scripted.session.send('one')
    await scripted.session.send('two')
    await expect(scripted.session.send('three')).rejects.toThrow('the scripted harness has no reply for request 3')

    const {engine: failing} = await launch()
    await failing.reply(
      TestLLM.failAfter(Object.assign(new Error('prompt is too long'), {code: CONTEXT_OVERFLOW_CODE})),
    )
    await expect(failing.session.send('one')).rejects.toMatchObject({
      message: 'prompt is too long',
      code: CONTEXT_OVERFLOW_CODE,
    })

    const {engine: restarted} = await launch()
    const succeeded = await restarted.event('session.execution.succeeded')
    await restarted.restart()
    await restarted.reply(TestLLM.text('After the restart'))
    await restarted.session.send('one')
    expect(await succeeded.arrived).toMatchObject({type: 'session.execution.succeeded'})

    const {engine: held} = await launch()
    const gate = await held.gate()
    await held.reply(TestLLM.text('never sent'), TestLLM.text('Second answer'))
    const turn = held.session.send('one')
    await gate.started
    await held.session.stop()
    await expect(turn).resolves.toBeUndefined()
    await held.session.send('two')
    expect(await held.requests()).toHaveLength(2)

    const thinking = await launch()
    await thinking.engine.reply(TestLLM.thinking('The user wants a greeting', 'Hello there'))
    await thinking.engine.session.send('Say hello')
    const {messages} = await thinking.client.chat.hydrate({sessionId: thinking.engine.session.id})
    expect(messages.at(-1)?.parts).toMatchObject([
      {type: 'thinking', content: 'The user wants a greeting'},
      {type: 'text', content: 'Hello there'},
    ])

    const {engine: versioned} = await launch({}, {git: true})
    await versioned.write('src/app.ts', 'export const answer = 42\n')
    await versioned.commit('add the app')
    const {stdout: log} = await run('git', ['log', '--format=%s'], {cwd: versioned.root})
    expect(log.trim().split('\n')).toEqual(['add the app', 'initial'])
    const {stdout: status} = await run('git', ['status', '--porcelain'], {cwd: versioned.root})
    expect(status).toBe('')

    const {engine: unversioned} = await launch()
    await expect(unversioned.commit('nothing')).rejects.toThrow(
      'this engine has no git project: make it with git: true',
    )

    const {engine: matching} = await launch()
    const other = await matching.newSession('Other')
    const wait = await matching.event('session.execution.succeeded', {data: {sessionID: other.id}})
    await matching.reply(TestLLM.text('First'), TestLLM.text('Second'))
    await matching.session.send('In the first session')
    await other.send('In the other session')
    expect(await wait.arrived).toEqual({type: 'session.execution.succeeded', data: {sessionID: other.id}})

    const first = await launch()
    await first.engine.setting({scope: 'global', namespace: 'kit', key: 'theme', value: 'dark'})
    await first.engine.setting({scope: 'project', namespace: 'kit', key: 'layout', value: 'wide'})
    await first.engine.restart()
    const second = await launch({}, {home: first.engine.home})
    expect(second.engine.home).toBe(first.engine.home)
    expect((await second.client.settings.all({scope: 'global', namespace: 'kit'})).value).toEqual({theme: 'dark'})
    expect((await second.client.settings.all({scope: 'project', namespace: 'kit'})).value).toEqual({})

    const {engine: realClock} = await launch()
    await expect(realClock.clock.advance(Promise.resolve())).rejects.toThrow(
      "this engine runs on the real clock: make it with clock: 'test'",
    )
    await expect(realClock.clock.drain()).rejects.toThrow(
      "this engine runs on the real clock: make it with clock: 'test'",
    )

    const {engine: coded} = await launch()
    for (const name of ['two-words', '9lives', 'x(1)']) {
      await expect(coded.session.tool(name).call({})).rejects.toThrow(
        `the tool name "${name}" is not a plain identifier`,
      )
      await expect(coded.outside().call(name, {})).rejects.toThrow(`the tool name "${name}" is not a plain identifier`)
    }

    const plain = await launch()
    const plainListed = await plain.client.sessions.list({limit: 20})
    expect(plainListed.sessions.map((session) => session.origin)).toEqual(['conciv'])

    const {client} = await launch(
      {},
      {
        harnesses: [
          {
            id: 'engine',
            sessions: [
              {
                id: 'past-here',
                derivedTitle: 'Fix the login form',
                updatedAt: 1_000,
                messages: [
                  {id: 'm1', role: 'user', parts: [{type: 'text', content: 'first question'}]},
                  {id: 'm2', role: 'assistant', parts: [{type: 'text', content: 'first answer'}]},
                  {id: 'm3', role: 'user', parts: [{type: 'text', content: 'second question'}]},
                  {id: 'm4', role: 'assistant', parts: [{type: 'text', content: 'second answer'}]},
                ],
              },
              {
                id: 'past-elsewhere',
                cwd: '/elsewhere/other-app',
                derivedTitle: 'Other app',
                updatedAt: 2_000,
                messages: [],
              },
            ],
          },
        ],
      },
    )
    const listed = await client.sessions.list({limit: 20})
    expect(listed.sessions.filter((session) => session.origin === 'external')).toEqual([
      expect.objectContaining({
        title: 'Fix the login form',
        native: expect.objectContaining({nativeId: 'past-here'}),
      }),
    ])

    const latest = await client.sessions.preview({harness: 'engine', nativeId: 'past-here', before: null, limit: 2})
    expect(latest.messages.map((message) => message.id)).toEqual(['m3', 'm4'])
    expect(latest.earlier).not.toBeNull()

    const earlier = await client.sessions.preview({
      harness: 'engine',
      nativeId: 'past-here',
      before: latest.earlier,
      limit: 2,
    })
    expect(earlier).toEqual({
      messages: [expect.objectContaining({id: 'm1'}), expect.objectContaining({id: 'm2'})],
      earlier: null,
    })
  })
})
