import {assert, expect} from 'vitest'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'
import {startCollector} from '../utils/otlp-collector.js'

test('Stop closes the adapter iterator once while its reply is still gated', async ({launch}) => {
  const collector = startCollector()
  try {
    const {engine, client} = await launch({}, {env: {OTEL_EXPORTER_OTLP_ENDPOINT: await collector.endpoint()}})
    const sessionId = engine.session.id
    const gate = await engine.gate()
    await engine.reply(TestLLM.text('This reply stays behind the gate.'))
    const sending = engine.session.send('Start a reply')
    await gate.started
    const {activeRun} = await client.chat.hydrate({sessionId})
    assert.isNotNull(activeRun)

    await engine.session.stop()
    const stopped = await client.chat.hydrate({sessionId})
    expect(stopped.activeRun).toBeNull()
    expect(stopped.lastRun).toMatchObject({runId: activeRun.runId, phase: 'aborted'})
    await sending

    await engine.restart()
    const spans = collector.spans()
    const turn = spans.find(
      (span) => span.name === 'ChatServer.turn' && span.attributes['conciv.run.id'] === activeRun.runId,
    )
    assert.isDefined(turn)
    for (const name of ['ChatServer.prepareTurn', 'ChatServer.saveStoppedTurn']) {
      const children = spans.filter(
        (span) => span.name === name && span.attributes['conciv.run.id'] === activeRun.runId,
      )
      expect(children).toMatchObject([{parentSpanId: turn.spanId, traceId: turn.traceId}])
    }
    const closes = spans.filter((span) => span.name === 'ChatServer.closeAdapter')
    expect(closes).toMatchObject([{failed: false}])
  } finally {
    await collector.close()
  }
})
