import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {describe, expect} from 'vitest'
import {test} from '../utils/engine-test.js'
import {makeRpcClient} from '@conciv/client'
import {browserClient} from '@internal/engine-kit'
import {TestLLM} from '../utils/engine.js'
import {CONTEXT_OVERFLOW_CODE} from '@conciv/types/chat-event-types'

describe('start', () => {
  test('a malformed access token is refused at start, a started engine answers its token on http and the socket only, keeps the engine and widget logs at error by default, and with logLevel info its Effect logs are stored and still read back after a restart, where a level set while it ran beats the config and CONCIV_LOG_LEVEL beats both, and with the widget level raised each widget event it writes is stored as its own row; redaction switched on at runtime masks an email a caller sent and keeps a Vite dep path intact, survives a restart, stores a widget event written while it is on masked, and CONCIV_LOG_REDACT beats it and the config, while a CONCIV_LOG_LEVEL or CONCIV_LOG_REDACT that does not parse pins nothing', async ({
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
      engine: 'error',
      widget: 'error',
      redact: false,
      dropped: 0,
    })

    const logged = await createEngine({logLevel: 'info'}, {fs: {filewatcher: true}})
    const before = makeRpcClient(logged.address.apiBase, {token: logged.address.token})
    expect(await before.logs.setLevel({level: 'debug', scope: 'engine'})).toEqual({
      engine: 'debug',
      widget: 'info',
      redact: false,
      dropped: 0,
    })
    await logged.restart()
    const after = makeRpcClient(logged.address.apiBase, {token: logged.address.token})
    expect(await readLevels(after)).toEqual({engine: 'debug', widget: 'info', redact: false, dropped: 0})
    expect(await after.logs.setRedact({redact: true})).toEqual({
      engine: 'debug',
      widget: 'info',
      redact: true,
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
        async () => (await after.logs.query({text: 'rpc logs.query', where: 'source == "engine"', limit: 50})).events,
      )
      .toContainEqual(expect.objectContaining({requestId: `reported by [REDACTED] in ${depPath}`}))
    expect(
      (await after.logs.query({text: 'watcher started', where: 'source == "engine"', limit: 10})).events,
    ).toContainEqual(expect.objectContaining({level: 'info', message: 'watcher started'}))
    expect(await after.logs.setLevel({level: 'debug', scope: 'widget'})).toEqual({
      engine: 'debug',
      widget: 'debug',
      redact: true,
      dropped: 0,
    })
    await after.logs.write({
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
          fields: {message: 'page fetch failed', url: 'https://example.test/widget-page', reporter: 'ada@example.com'},
        },
      ],
    })
    const widgetRows = (await after.logs.query({where: 'source == "client"', limit: 10})).events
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
          data: {url: 'https://example.test/widget-page', reporter: '[REDACTED]'},
        }),
      ]),
    )
    const writeRows = (await after.logs.query({text: 'rpc logs.write', where: 'source == "engine"', limit: 10})).events
    expect(writeRows).toEqual([expect.objectContaining({message: 'rpc logs.write'})])
    expect(JSON.stringify(writeRows[0]?.data)).not.toMatch(/tool card opened|page fetch failed/)
    await logged.restart()
    expect(await readLevels(makeRpcClient(logged.address.apiBase, {token: logged.address.token}))).toEqual({
      engine: 'debug',
      widget: 'debug',
      redact: true,
      dropped: 0,
    })

    const pinned = await createEngine(
      {logLevel: 'info', logRedact: true},
      {env: {CONCIV_LOG_LEVEL: 'warn', CONCIV_LOG_REDACT: 'off'}},
    )
    const pinnedRpc = makeRpcClient(pinned.address.apiBase, {token: pinned.address.token})
    expect(await pinnedRpc.logs.setLevel({level: 'debug', scope: 'all'})).toEqual({
      engine: 'debug',
      widget: 'debug',
      redact: false,
      dropped: 0,
    })
    expect(await pinnedRpc.logs.setRedact({redact: true})).toMatchObject({redact: true})
    await pinned.restart()
    expect(await readLevels(pinnedRpc)).toEqual({engine: 'warn', widget: 'warn', redact: false, dropped: 0})

    const misspelt = await createEngine({}, {env: {CONCIV_LOG_LEVEL: 'verbose', CONCIV_LOG_REDACT: 'ture'}})
    const misspeltRpc = makeRpcClient(misspelt.address.apiBase, {token: misspelt.address.token})
    await misspeltRpc.logs.setLevel({level: 'debug', scope: 'all'})
    expect(await misspeltRpc.logs.setRedact({redact: true})).toMatchObject({redact: true})
    await misspelt.restart()
    expect(await readLevels(misspeltRpc)).toEqual({engine: 'debug', widget: 'debug', redact: true, dropped: 0})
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
