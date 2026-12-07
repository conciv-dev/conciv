import {describe} from 'vitest'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'
import {z} from 'zod'
import {approvalRows, hydratedRows, sendTurn, streamedRows} from '../utils/program-rows.js'

describe.concurrent('asks', () => {
  test('a permission rule that denies the action fails the call and says it is denied', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({
      plugins: ['./test/fixtures/plugins/guarded'],
      permission: {'guarded.write': 'deny'},
    })

    const failure = await engine.session.tool('guarded_write').failure({file: 'notes.txt'})

    expect(JSON.parse(failure.message)).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({message: expect.stringContaining('Permission denied: guarded.write')}),
      }),
    )
  })

  test("a tool's fallback ask makes the call wait for approval even when every action is allowed, a program call stopped while it waits says it was stopped on the program's row, a call still waiting after 10 s answers a running job whose result reaches the idle session once allowed, and a turn whose script runs past 10 s gets its result, capped like any script result, in the same run through wait_jobs while the run streams one program row from running to succeeded that a reload reads", async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine(
      {plugins: ['./test/fixtures/plugins/guarded'], permission: 'allow'},
      {clock: 'test'},
    )

    const call = engine.session.tool('guarded_read').call({file: 'notes.txt'})
    await engine.session.approve()

    expect(await call).toEqual({read: 'notes.txt'})

    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {
        typescriptCode: "return await external_guarded_read({file: 'notes.txt'})",
      }),
    )
    const asked = await engine.event('permission.asked')
    const turn = engine.session.send('Read my notes')
    const stoppedAsk = z.object({id: z.string(), source: z.object({id: z.string()})}).parse((await asked.arrived).data)
    await engine.session.stop()
    await turn

    const {messages} = await connect(engine).chat.hydrate({sessionId: engine.session.id})
    expect(messages.flatMap((message) => message.parts)).toContainEqual(
      expect.objectContaining({
        type: 'activity',
        activityType: 'code-mode.calls',
        content: expect.objectContaining({
          status: 'cancelled',
          calls: [
            expect.objectContaining({
              status: 'failed',
              outcome: 'cancelled',
              error: expect.stringContaining('The call to tool "guarded_read" was stopped before it finished'),
            }),
          ],
        }),
      }),
    )
    expect(await approvalRows(connect(engine), engine.session.id)).toContainEqual(
      expect.objectContaining({
        approvalId: stoppedAsk.id,
        status: 'denied',
        detail: expect.objectContaining({toolCallId: stoppedAsk.source.id, ended: 'cancelled'}),
      }),
    )

    await engine.reply(TestLLM.text('Noted'))
    const woken = await engine.gate()
    const laterAsked = await engine.event('permission.asked')
    const slow = await engine.clock.advance(engine.session.tool('guarded_read').call({file: 'later.txt'}))
    expect(slow).toEqual({
      job: expect.stringMatching(/^cm_/),
      status: 'running',
      wait: {tool: 'wait_jobs', input: {jobs: [expect.stringMatching(/^cm_/)]}},
    })
    const later = z.object({id: z.string()}).parse((await laterAsked.arrived).data)
    await engine.rpc.call('asks', 'reply', {sessionId: engine.session.id, requestId: later.id, decision: 'once'})
    await woken.started
    await woken.release()

    const wake = (await engine.requests()).at(-1)
    expect(wake?.messages.at(-1)).toEqual(
      expect.objectContaining({
        role: 'user',
        content: expect.stringContaining(JSON.stringify({result: {read: 'later.txt'}, logs: []})),
      }),
    )

    await engine.reply(
      TestLLM.toolCall('c2', 'execute_typescript', {
        typescriptCode:
          "const read = await external_guarded_read({file: 'third.txt'}); return {...read, pad: 'x'.repeat(60000)}",
      }),
      TestLLM.toolCall('c3', 'wait_jobs', {}),
      TestLLM.text('Read it'),
    )
    const thirdAsked = await engine.event('permission.asked')
    const rpc = connect(engine)
    const reading = sendTurn(rpc, engine.session.id, 'Read my third note')
    const third = z.object({id: z.string()}).parse((await thirdAsked.arrived).data)
    const waiting = await engine.gate()
    await engine.clock.advance(waiting.started)
    await waiting.release()
    await engine.rpc.call('asks', 'reply', {sessionId: engine.session.id, requestId: third.id, decision: 'once'})
    const streamed = streamedRows(await reading)

    expect(new Set(streamed.map((row) => row.id)).size).toBe(1)
    expect(streamed.map((row) => row.program.status)).toEqual(expect.arrayContaining(['running', 'succeeded']))
    expect(streamed.at(-1)?.program).toEqual(expect.objectContaining({toolCallId: 'c2', status: 'succeeded'}))
    const reloaded = await hydratedRows(rpc, engine.session.id)
    expect(reloaded.filter((row) => row.id === streamed.at(-1)?.id)).toEqual([streamed.at(-1)])

    const [handedOff, waited] = (await engine.requests()).slice(-2)
    expect(JSON.stringify(handedOff?.messages.at(-1))).toContain(String.raw`\"status\":\"running\"`)
    expect(JSON.stringify(waited?.messages.at(-1))).toContain('completed')
    expect(JSON.stringify(waited?.messages.at(-1))).toContain('third.txt')
    expect(JSON.stringify(waited?.messages.at(-1))).toContain('conciv:truncated')
    expect(JSON.stringify(waited?.messages.at(-1)).length).toBeLessThan(20_000)
    expect(JSON.stringify(await engine.requests())).not.toContain('The user answered your approval requests')
  })

  test("a plugin lists, reads and answers the session's pending ask, another session can neither read nor answer it: once lets the call finish, always is saved for that file and answers the other ask it covers so the next call does not ask, and reject fails the call, each answer read back from a reload on the asking call's approval row", async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine({
      plugins: ['./test/fixtures/plugins/guarded'],
      permission: {'guarded.write': 'ask'},
    })
    const sessionId = engine.session.id
    const asked = z.object({id: z.string(), source: z.object({id: z.string()})})
    const reloaded = async (requestId: string) =>
      (await approvalRows(connect(engine), sessionId)).find((row) => row.approvalId === requestId)

    const onceAsk = await engine.event('permission.asked')
    const once = engine.session.tool('guarded_write').call({file: 'notes.txt'})
    const {id: onceId, source: onceCall} = asked.parse((await onceAsk.arrived).data)
    const pending = {id: onceId, action: 'guarded.write', resources: ['notes.txt']}
    const otherSession = {sessionId: 'ses_another_session', requestId: onceId}
    await expect(engine.rpc.call('asks', 'get', otherSession)).rejects.toThrow('RPC call failed')
    await expect(engine.rpc.call('asks', 'reply', {...otherSession, decision: 'once'})).rejects.toThrow(
      'RPC call failed',
    )
    expect(await engine.rpc.call('asks', 'list', {sessionId})).toEqual([pending])
    expect(await engine.rpc.call('asks', 'get', {sessionId, requestId: onceId})).toEqual(pending)
    expect(await engine.rpc.call('asks', 'reply', {sessionId, requestId: onceId, decision: 'once'})).toEqual({
      replied: true,
    })
    expect(await once).toEqual({written: 'notes.txt'})
    expect(await engine.rpc.call('asks', 'list', {sessionId})).toEqual([])
    expect(await reloaded(onceId)).toEqual(
      expect.objectContaining({
        status: 'granted',
        detail: expect.objectContaining({toolCallId: onceCall.id, reply: 'once'}),
      }),
    )

    const alwaysAsk = await engine.event('permission.asked')
    const always = engine.session.tool('guarded_write').call({file: 'notes.txt'})
    const {id: alwaysId, source: alwaysCall} = asked.parse((await alwaysAsk.arrived).data)
    const coveredAsk = await engine.event('permission.asked')
    const covered = engine.session.tool('guarded_write').call({file: 'notes.txt'})
    const {id: coveredId, source: coveredCall} = asked.parse((await coveredAsk.arrived).data)
    await engine.rpc.call('asks', 'reply', {sessionId, requestId: alwaysId, decision: 'always'})
    expect(await always).toEqual({written: 'notes.txt'})
    expect(await covered).toEqual({written: 'notes.txt'})
    expect([await reloaded(alwaysId), await reloaded(coveredId)]).toEqual([
      expect.objectContaining({
        status: 'granted',
        detail: expect.objectContaining({toolCallId: alwaysCall.id, reply: 'always'}),
      }),
      expect.objectContaining({
        status: 'granted',
        detail: expect.objectContaining({toolCallId: coveredCall.id, reply: 'always'}),
      }),
    ])

    expect(await engine.session.tool('guarded_write').call({file: 'notes.txt'})).toEqual({written: 'notes.txt'})
    expect(await engine.rpc.call('asks', 'list', {sessionId})).toEqual([])

    const rejectAsk = await engine.event('permission.asked')
    const rejected = engine.session.tool('guarded_write').failure({file: 'other.txt'})
    const {id: rejectId, source: rejectCall} = asked.parse((await rejectAsk.arrived).data)
    await engine.rpc.call('asks', 'reply', {sessionId, requestId: rejectId, decision: 'reject'})
    expect(await rejected).toEqual(expect.objectContaining({tool: 'guarded_write'}))
    expect(await engine.rpc.call('asks', 'list', {sessionId})).toEqual([])
    expect(await reloaded(rejectId)).toEqual({
      approvalId: rejectId,
      title: 'guarded.write other.txt',
      status: 'denied',
      detail: {toolCallId: rejectCall.id, input: {}, always: true},
    })
  })

  test('an ask still open when the engine restarts reads cancelled on its row after the restart, and an answer to it is refused and leaves the row cancelled', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine(
      {plugins: ['./test/fixtures/plugins/guarded'], permission: {'guarded.write': 'ask'}},
      {clock: 'test'},
    )
    const asked = await engine.event('permission.asked')
    await engine.clock.advance(engine.session.tool('guarded_write').call({file: 'notes.txt'}))
    const {id} = z.object({id: z.string()}).parse((await asked.arrived).data)

    await engine.restart()

    const cancelled = expect.objectContaining({
      approvalId: id,
      status: 'denied',
      detail: expect.objectContaining({ended: 'cancelled'}),
    })
    expect(await approvalRows(connect(engine), engine.session.id)).toContainEqual(cancelled)
    await expect(connect(engine).chat.permissionDecision({approvalId: id, reply: 'once'})).rejects.toThrow()
    expect(await approvalRows(connect(engine), engine.session.id)).toContainEqual(cancelled)
  })

  test('an Effect plugin tool asks through its call: the ask names that call, and once lets the call finish', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/asking-notes']})
    const asked = await engine.event('permission.asked')

    const published = engine.session.tool('notes_publish').call({title: 'Launch plan'})
    await engine.session.approve()
    expect(await published).toEqual({published: 'Launch plan'})

    const request = z.object({source: z.object({id: z.string()})}).parse((await asked.arrived).data)
    const calls = (await hydratedRows(connect(engine), engine.session.id)).flatMap((row) => row.program.calls)
    expect(calls.map(({id, args, status}) => ({id, args, status}))).toEqual([
      {id: request.source.id, args: {title: 'Launch plan'}, status: 'succeeded'},
    ])
  })
})
