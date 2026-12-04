import {describe} from 'vitest'
import {z} from 'zod'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'
import {hydratedRows, sendTurn, streamedRows} from '../utils/program-rows.js'

describe('a program the agent runs in its turn', () => {
  test("the run streams the program's row as its calls settle, the result the agent reads names the job, and a reload reads the same row", async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/weather']})
    const rpc = connect(engine)
    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {
        typescriptCode: "console.log('asking'); return await external_forecast({city: 'Lisbon'})",
      }),
      TestLLM.text('It is sunny in Lisbon'),
    )

    const streamed = streamedRows(await sendTurn(rpc, engine.session.id, 'What is the weather in Lisbon?'))

    const last = streamed.at(-1)
    expect(new Set(streamed.map((row) => row.id))).toEqual(new Set([`codemode-${last?.program.job}`]))
    expect(last?.program).toEqual(
      expect.objectContaining({
        toolCallId: 'c1',
        origin: 'chat',
        status: 'succeeded',
        calls: [
          expect.objectContaining({
            name: expect.stringMatching(/forecast$/),
            args: {city: 'Lisbon'},
            status: 'succeeded',
            result: {city: 'Lisbon', sky: 'sunny'},
          }),
        ],
        console: [expect.objectContaining({message: expect.stringContaining('asking')})],
      }),
    )
    const [, second] = await engine.requests()
    expect(second?.messages.at(-1)).toMatchObject({
      role: 'tool',
      toolCallId: 'c1',
      content: expect.stringContaining('sunny'),
    })
    expect(JSON.stringify(second?.messages.at(-1))).toContain(String.raw`\"job\":\"${last?.program.job}\"`)
    expect(await hydratedRows(rpc, engine.session.id)).toEqual([last])
  })

  test.for([
    {
      ending: 'the program throws after its call',
      code: "await external_forecast({city: 'Porto'}); throw new Error('boom')",
      status: 'failed',
      call: 'succeeded',
    },
    {
      ending: 'a call the program makes fails',
      code: 'return await external_forecast({town: 1})',
      status: 'failed',
      call: 'failed',
    },
  ])(
    '$ending: the row says the program $status and its call $call',
    async ({code, status, call}, {createEngine, connect, expect}) => {
      const engine = await createEngine({plugins: ['./test/fixtures/plugins/weather']})
      const rpc = connect(engine)
      await engine.reply(TestLLM.toolCall('c1', 'execute_typescript', {typescriptCode: code}), TestLLM.text('Done'))

      await sendTurn(rpc, engine.session.id, 'Check the weather')

      expect(await hydratedRows(rpc, engine.session.id)).toEqual([
        expect.objectContaining({
          program: expect.objectContaining({status, calls: [expect.objectContaining({status: call})]}),
        }),
      ])
    },
  )
})

describe('a program handed off after 10 s', () => {
  const AskedSchema = z.object({id: z.string()})
  const HandedOffSchema = z.object({job: z.string()})

  test("the job settles before anyone waits: it saves its settled row with the session's activity rows, and a reload reads it, also after an engine restart", async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine(
      {plugins: ['./test/fixtures/plugins/guarded'], permission: 'allow'},
      {clock: 'test'},
    )
    await engine.reply(TestLLM.text('Noted'))
    const woken = await engine.gate()
    const asked = await engine.event('permission.asked')
    const handedOff = HandedOffSchema.parse(
      await engine.clock.advance(engine.session.tool('guarded_read').call({file: 'later.txt'})),
    )
    const request = AskedSchema.parse((await asked.arrived).data)
    await engine.rpc.call('asks', 'reply', {sessionId: engine.session.id, requestId: request.id, decision: 'once'})
    await woken.started
    await woken.release()

    const settled = await hydratedRows(connect(engine), engine.session.id)
    expect(settled).toEqual([
      {
        id: `codemode-${handedOff.job}`,
        program: expect.objectContaining({
          origin: 'mcp',
          status: 'succeeded',
          calls: [expect.objectContaining({status: 'succeeded', result: {read: 'later.txt'}})],
        }),
      },
    ])

    await engine.restart()

    expect(await hydratedRows(connect(engine), engine.session.id)).toEqual(settled)
  })

  test('the engine restarts while the job still runs: the stored row is no longer live, so a reload reads it cancelled with its call stopped', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine(
      {plugins: ['./test/fixtures/plugins/guarded'], permission: 'allow'},
      {clock: 'test'},
    )
    const asked = await engine.event('permission.asked')
    const handedOff = HandedOffSchema.parse(
      await engine.clock.advance(engine.session.tool('guarded_read').call({file: 'later.txt'})),
    )
    await asked.arrived

    await engine.restart()

    expect(await hydratedRows(connect(engine), engine.session.id)).toEqual([
      {
        id: `codemode-${handedOff.job}`,
        program: expect.objectContaining({
          status: 'cancelled',
          calls: [expect.objectContaining({status: 'failed', outcome: 'cancelled'})],
        }),
      },
    ])
  })

  test('wait_jobs in the same run follows the running job: the original call and the wait stream the same row id, from running to settled, and a reload reads one row', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine(
      {plugins: ['./test/fixtures/plugins/guarded'], permission: 'allow'},
      {clock: 'test'},
    )
    const rpc = connect(engine)
    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {
        typescriptCode: "return await external_guarded_read({file: 'third.txt'})",
      }),
      TestLLM.toolCall('c2', 'wait_jobs', {}),
      TestLLM.text('Read it'),
    )
    const asked = await engine.event('permission.asked')
    const reading = sendTurn(rpc, engine.session.id, 'Read my third note')
    const request = AskedSchema.parse((await asked.arrived).data)
    const waiting = await engine.gate()
    await engine.clock.advance(waiting.started)
    await waiting.release()
    await engine.rpc.call('asks', 'reply', {sessionId: engine.session.id, requestId: request.id, decision: 'once'})

    const streamed = streamedRows(await reading)

    expect(new Set(streamed.map((row) => row.id)).size).toBe(1)
    expect(streamed.map((row) => row.program.status)).toEqual(expect.arrayContaining(['running', 'succeeded']))
    expect(streamed.at(-1)?.program).toEqual(
      expect.objectContaining({
        toolCallId: 'c1',
        status: 'succeeded',
        calls: [expect.objectContaining({status: 'succeeded', result: {read: 'third.txt'}})],
      }),
    )
    expect(await hydratedRows(rpc, engine.session.id)).toEqual([streamed.at(-1)])
  })
})
