import {describe, expect, it} from 'vitest'
import {createORPCClient} from '@orpc/client'
import type {EngineClient} from '@conciv/client'
import {ChatEventType} from '@conciv/types/chat-event-types'
import {WidgetDrive, type ModelRequest} from '@conciv/protocol/simulation'
import {connectDriver, text, toolCall} from '@conciv/simulation/driver'
import {connectUi, typeInto} from '@conciv/simulation/frontend'
import {createFakeEngine} from '../../src/test-utils.js'

describe('a driver answers the fake engine in simulation, as it answers the real one', () => {
  const SESSION = 'ses_driven'

  const COMPOSER = {
    id: 'composer',
    role: 'textbox',
    label: 'Message the conciv agent',
    element: 3,
  }

  const TYPED = {focused: {renderable: 3, editor: true}, elements: []}

  async function answerAsWidget(client: EngineClient, signal: AbortSignal): Promise<void> {
    const events = await client.event.subscribe(undefined, {signal})
    for await (const event of events) {
      if (event.type !== `rpc.${WidgetDrive.id}.call`) continue
      const {requestId, request} = WidgetDrive.events.call.schema.parse(event.data)
      const value = request.type === 'ui.snapshot' ? {format: 'conciv-ui-snapshot-v1', nodes: [COMPOSER]} : TYPED
      await client.plugin.invoke({
        rpcId: WidgetDrive.id,
        method: 'result',
        input: {requestId, outcome: {type: 'success', value}},
      })
    }
  }

  it('the driver answers each model turn, a tool it asks for runs after the latency the engine reads, and ui calls reach the widget and come back', async () => {
    const latencies: string[] = []
    const engine = createFakeEngine({
      simulation: true,
      sessions: [{id: SESSION}],
      toolLatencyMs: () => {
        latencies.push('read')
        return 0
      },
      tools: {page_text: {run: () => ({text: 'Demo app'})}},
    })
    const client = createORPCClient<EngineClient>(engine.connection.link)
    const asked: ModelRequest[] = []
    const driver = await connectDriver(engine.drive().backend)
    driver.serve((request) => {
      asked.push(request)
      return asked.length === 1 ? toolCall('c1', 'page_text', {selector: 'h1'}) : text('It is the Demo app')
    })

    const events = await client.chat.send({
      sessionId: SESSION,
      runId: 'run_1',
      messages: [{id: 'm1', role: 'user', content: 'What is on the page?'}],
    })
    const said: string[] = []
    for await (const event of events) if (event.type === ChatEventType.TEXT_MESSAGE_CONTENT) said.push(event.delta)

    expect(said.join('')).toBe('It is the Demo app')
    expect(latencies).toEqual(['read'])
    expect(asked[0]?.messages).toMatchObject([{role: 'user', content: 'What is on the page?'}])
    expect(JSON.stringify(asked[1]?.messages)).toContain('Demo app')
    await driver.close()

    const widget = new AbortController()
    const answering = answerAsWidget(client, widget.signal)
    const ui = await connectUi(engine.drive().ui)

    expect(await typeInto(ui.client, 'textbox', 'Message the conciv agent', 'Hello')).toEqual(TYPED)
    ui.close()
    widget.abort()
    await answering.catch(() => undefined)
    engine.dispose()
  })
})
