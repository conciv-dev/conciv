import {join} from 'node:path'
import {inspect} from 'node:util'
import {ConfigProvider, Effect} from 'effect'
import {describe, expect} from 'vitest'
import {z} from 'zod'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {askingToolProvisioner} from '../../src/ai.js'
import type {LogEntry} from '../../src/util/observability/host-sink.js'
import {startObservability} from '../../src/engine/runtime/observability.js'
import * as LogLevel from '../../src/util/observability/log-level.js'
import {test} from '../utils/engine-parts.js'

describe('engine spans', () => {
  const JsonRpcErrorSchema = z.object({error: z.object({code: z.number()})})

  function postJson(url: string, body: unknown, headers: Record<string, string>): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers: {...headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream'},
      body: JSON.stringify(body),
    })
  }

  test('without an OTLP endpoint the engine has no tracer, a log level set before the engine database is open applies at once, an Error logged while redaction is on reaches the host with its email masked, also nested in an array inside an object, a circular value reaches it with the cycle marked, and a traced tool bridge answers a body that is not an object with a JSON-RPC error', async ({
    otlpEndpoint,
  }) => {
    const emitted: LogEntry[] = []
    const loop: Record<string, unknown> = {owner: 'ada@example.com'}
    loop['self'] = loop
    const untraced = await startObservability({
      home: tempDir('conciv-spans-home-'),
      fallbackRoots: join(tempDir('conciv-spans-'), 'plugin-host'),
      configProvider: ConfigProvider.fromEnv({env: {}}),
      engineId: 'spans-untraced-engine',
      log: {emit: (entry) => emitted.push(entry)},
    })
    const untracedTracer = untraced.tracer
    const levels = await Effect.runPromiseWith(untraced.context)(
      LogLevel.Service.use((service) => service.set('debug', 'engine').pipe(Effect.andThen(service.get))),
    )
    await Effect.runPromiseWith(untraced.context)(
      LogLevel.Service.use((service) => service.setRedact(true)).pipe(
        Effect.andThen(Effect.logError('engine failed', {failure: new Error('sent by ada@example.com')})),
        Effect.andThen(Effect.logWarning('looped', {loop})),
        Effect.andThen(
          Effect.logError('retries failed', {request: {attempts: [new Error('retry for ada@example.com')]}}),
        ),
      ),
    )
    await untraced.dispose()
    expect(levels).toEqual({engine: 'debug', widget: 'error', redact: false})
    const failure = emitted.find((entry) => entry.message === 'engine failed')?.attributes?.['failure']
    expect(failure).toBeInstanceOf(Error)
    expect(inspect(failure)).toContain('Error: sent by [REDACTED]')
    expect(inspect(failure)).not.toContain('ada@example.com')
    const attempts = emitted.find((entry) => entry.message === 'retries failed')?.attributes?.['request']
    expect(attempts).toMatchObject({attempts: [expect.any(Error)]})
    expect(inspect(attempts)).toContain('Error: retry for [REDACTED]')
    expect(inspect(attempts)).not.toContain('ada@example.com')
    expect(emitted.find((entry) => entry.message === 'looped')?.attributes).toMatchObject({
      loop: {owner: '[REDACTED]', self: '[Circular]'},
    })
    expect(untracedTracer).toBeUndefined()

    const observability = await startObservability({
      home: tempDir('conciv-spans-home-'),
      fallbackRoots: join(tempDir('conciv-spans-'), 'plugin-host'),
      configProvider: ConfigProvider.fromEnv({env: {OTEL_EXPORTER_OTLP_ENDPOINT: otlpEndpoint}}),
      engineId: 'spans-bridge-engine',
    })
    try {
      expect(observability.tracer).toBeDefined()
      const bridge = await askingToolProvisioner(
        async () => ({allowed: false, message: 'no asks here'}),
        observability.tracer,
        {runFork: () => undefined},
      ).provision([], {threadId: 'spans-bridge', provider: 'local-process'})
      try {
        const headers = {authorization: `Bearer ${bridge.token}`}
        expect(JsonRpcErrorSchema.parse(await (await postJson(bridge.url, [], headers)).json()).error.code).toBe(-32601)
        expect(JsonRpcErrorSchema.parse(await (await postJson(bridge.url, 42, headers)).json()).error.code).toBe(-32600)
      } finally {
        await bridge.close()
      }
    } finally {
      await observability.dispose()
    }
  })
})
