import {describe} from 'vitest'
import {z} from 'zod'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'
import {hydratedRows, sendTurn, streamedRows} from '../utils/program-rows.js'

describe('a program the agent runs in its turn', () => {
  test("the run streams the program's row as its calls settle, the result the agent reads names the job, and a reload reads the same row; a program it points at another session's tab is refused and one at its own tab runs; a host's TanStack devtools bus can clone every event the turns send it", async ({
    createEngine,
    connect,
    expect,
  }) => {
    const bus = new EventTarget()
    const forwarded: unknown[] = []
    const refused: unknown[] = []
    bus.addEventListener('tanstack-connect', () => bus.dispatchEvent(new CustomEvent('tanstack-connect-success')))
    bus.addEventListener('tanstack-dispatch-event', (event) => {
      if (event instanceof CustomEvent)
        bus.dispatchEvent(new CustomEvent('tanstack-devtools-global', {detail: event.detail}))
    })
    bus.addEventListener('tanstack-devtools-global', (event) => {
      if (!(event instanceof CustomEvent)) return
      try {
        forwarded.push(structuredClone(event.detail))
      } catch (error) {
        refused.push(error)
      }
    })
    globalThis.__TANSTACK_EVENT_TARGET__ = bus
    try {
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

      const {sessionId: other} = await rpc.sessions.create()
      await engine.reply(
        TestLLM.toolCall('c2', 'execute_typescript', {typescriptCode: "return 'elsewhere'", tab: other}),
        TestLLM.toolCall('c3', 'execute_typescript', {typescriptCode: "return 'at home'", tab: engine.session.id}),
        TestLLM.text('Done'),
      )
      await sendTurn(rpc, engine.session.id, 'Run it in the other tab, then here')
      const [, , asked, refusedReply, ownReply] = await engine.requests()
      expect(asked?.tools.find((tool) => tool.name === 'execute_typescript')?.inputSchema).toMatchObject({
        properties: {typescriptCode: {type: 'string'}, tab: {type: 'string'}},
      })
      expect(refusedReply?.messages.at(-1)).toMatchObject({
        role: 'tool',
        toolCallId: 'c2',
        content: expect.stringContaining(`ai.TAB_NOT_YOURS: tab ${other} is not yours to act in`),
      })
      expect(ownReply?.messages.at(-1)).toMatchObject({
        role: 'tool',
        toolCallId: 'c3',
        content: expect.stringContaining('at home'),
      })
      expect(forwarded).toContainEqual(
        expect.objectContaining({type: 'tanstack-ai-devtools:middleware:config:transformed'}),
      )
      expect(refused).toEqual([])
    } finally {
      globalThis.__TANSTACK_EVENT_TARGET__ = null
    }
  })
})

describe('a program handed off after 10 s', () => {
  const AskedSchema = z.object({id: z.string()})
  const HandedOffSchema = z.object({job: z.string()})

  test('one job settles before anyone waits and another still waits on its ask when the engine restarts: a reload reads the settled row as it was and the waiting one cancelled with its call stopped', async ({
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
    const settledJob = HandedOffSchema.parse(
      await engine.clock.advance(engine.session.tool('guarded_read').call({file: 'later.txt'})),
    )
    const request = AskedSchema.parse((await asked.arrived).data)
    await engine.rpc.call('asks', 'reply', {sessionId: engine.session.id, requestId: request.id, decision: 'once'})
    await woken.started
    await woken.release()

    const settled = await hydratedRows(connect(engine), engine.session.id)
    expect(settled).toEqual([
      {
        id: `codemode-${settledJob.job}`,
        program: expect.objectContaining({
          origin: 'mcp',
          status: 'succeeded',
          calls: [expect.objectContaining({status: 'succeeded', result: {read: 'later.txt'}})],
        }),
      },
    ])

    const waitingAsked = await engine.event('permission.asked')
    const waitingJob = HandedOffSchema.parse(
      await engine.clock.advance(engine.session.tool('guarded_read').call({file: 'pending.txt'})),
    )
    await waitingAsked.arrived

    await engine.restart()

    expect(await hydratedRows(connect(engine), engine.session.id)).toEqual([
      ...settled,
      {
        id: `codemode-${waitingJob.job}`,
        program: expect.objectContaining({
          status: 'cancelled',
          calls: [expect.objectContaining({status: 'failed', outcome: 'cancelled'})],
        }),
      },
    ])
  })
})
