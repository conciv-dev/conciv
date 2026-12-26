import {describe} from 'vitest'
import {z} from 'zod'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'
import {hydratedRows, readFoldedRun, sendTurn, streamedRows} from '../utils/program-rows.js'

describe('a program the agent runs in its turn', () => {
  test("the run streams the program's row as its calls settle, the result the agent reads names the job, and a reload reads the same row with its console lines and status on the call it ran, reported once; the program takes no tab, it runs in the tab its turn was sent from; a host's TanStack devtools bus can clone every event the turns send it", async ({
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
      const folded = await readFoldedRun(rpc, {sessionId: engine.session.id, toolCallId: 'c1'})
      expect(folded.transcript).toEqual(
        expect.objectContaining({
          status: 'succeeded',
          console: [expect.objectContaining({message: expect.stringContaining('asking')})],
          calls: [expect.objectContaining({name: expect.stringMatching(/forecast$/), status: 'succeeded'})],
        }),
      )
      expect(folded.programRows).toBe(0)
      const [asked] = await engine.requests()
      expect(asked?.tools.find((tool) => tool.name === 'execute_typescript')?.inputSchema).toEqual(
        expect.objectContaining({properties: {typescriptCode: expect.objectContaining({type: 'string'})}}),
      )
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
