import {z} from 'zod'
import {join} from 'node:path'
import {isEqual} from 'es-toolkit'
import {describe, expect} from 'vitest'
import {Log} from '@internal/log/effect'
import {test} from '../utils/engine-parts.js'
import {LogSettings} from '@internal/log/server'
import {linesRuntime} from '../utils/runtime.js'
import {askingToolProvisioner} from '../../src/ai.js'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {startCollector} from '../utils/otlp-collector.js'
import {Cause, ConfigProvider, type Context, Effect, Stream} from 'effect'
import {startObservability} from '../../src/engine/runtime/observability.js'
import {effectiveLogs, type EffectiveLogs, type LogLevel as Level} from '@conciv/types/config-types'

describe('engine spans', () => {
  const JsonRpcErrorSchema = z.object({error: z.object({code: z.number()})})

  function postJson(url: string, body: unknown, headers: Record<string, string>): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers: {...headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream'},
      body: JSON.stringify(body),
    })
  }

  test('without an OTLP endpoint the engine has neither a tracer nor a meter and with one it has both, a log level set before the engine database is open applies at once, an Error logged while redaction is on leaves over OTLP with its email masked, also nested in an array inside an object, a circular value leaves with the cycle marked, a nested secret logged while redaction is on leaves over OTLP masked even when redaction is off by the flush, a line logged inside a span leaves over OTLP with the trace id of that span, and a traced tool bridge answers a body that is not an object with a JSON-RPC error', async ({
    otlpEndpoint,
  }) => {
    const project = (level: Level, redact: boolean) =>
      effectiveLogs({env: {}, project: {logLevel: level, logRedact: redact}, global: {}, config: {}})
    const saved = (context: Context.Context<LogSettings.Interface>, logs: EffectiveLogs) =>
      Effect.runPromiseWith(context)(
        LogSettings.Service.use((settings) =>
          settings.follow(Stream.make(logs)).pipe(
            Effect.andThen(
              settings.changes.pipe(
                Stream.filter((current) => isEqual(current, logs)),
                Stream.runHead,
              ),
            ),
          ),
        ),
      )
    const untraced = await startObservability({
      home: tempDir('conciv-spans-home-'),
      fallbackRoots: join(tempDir('conciv-spans-'), 'plugin-host'),
      configProvider: ConfigProvider.fromEnv({env: {}}),
      engineId: 'spans-untraced-engine',
    })
    const untracedTracer = untraced.tracer
    const untracedMeter = untraced.meter
    await saved(untraced.context, project('debug', false))
    const levels = await Effect.runPromiseWith(untraced.context)(
      LogSettings.Service.use((settings) => Effect.sync(settings.read)),
    )
    await untraced.dispose()
    expect(levels).toEqual({
      level: 'debug',
      redact: false,
      from: {level: 'project', redact: 'project'},
      config: {},
    })
    expect(untracedTracer).toBeUndefined()
    expect(untracedMeter).toBeUndefined()

    const observability = await startObservability({
      home: tempDir('conciv-spans-home-'),
      fallbackRoots: join(tempDir('conciv-spans-'), 'plugin-host'),
      configProvider: ConfigProvider.fromEnv({env: {OTEL_EXPORTER_OTLP_ENDPOINT: otlpEndpoint}}),
      engineId: 'spans-bridge-engine',
    })
    try {
      expect(observability.tracer).toBeDefined()
      expect(typeof observability.meter?.createHistogram).toBe('function')
      const bridge = await askingToolProvisioner(
        async () => ({allowed: false, message: 'no asks here'}),
        observability.tracer,
        linesRuntime(),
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

    const collector = startCollector()
    const exported = await startObservability({
      home: tempDir('conciv-spans-home-'),
      fallbackRoots: join(tempDir('conciv-spans-'), 'plugin-host'),
      configProvider: ConfigProvider.fromEnv({env: {OTEL_EXPORTER_OTLP_ENDPOINT: await collector.endpoint()}}),
      engineId: 'spans-otlp-logs-engine',
    })
    const loop: Record<string, unknown> = {owner: 'ada@example.com'}
    loop['self'] = loop
    const office = {city: 'Paris'}
    try {
      await saved(exported.context, project('debug', true))
      await Effect.runPromiseWith(exported.context)(
        Log.error('engine failed', {failure: new Error('sent by ada@example.com')}).pipe(
          Effect.andThen(Log.warn('looped', {loop, visits: {first: office, second: office}})),
          Effect.andThen(
            Log.error('both steps failed', {
              cause: Cause.combine(
                Cause.fail(new Error('the first step failed')),
                Cause.die(new Error('the second step died')),
              ),
            }),
          ),
          Effect.andThen(Log.error('retries failed', {request: {attempts: [new Error('retry for ada@example.com')]}})),
          Effect.andThen(Log.error('sign-in refused', {request: {password: 'hunter2', owner: 'ada@example.com'}})),
        ),
      )
      await saved(exported.context, project('debug', false))
      await Effect.runPromiseWith(exported.context)(
        Log.warn('inside a traced step').pipe(Effect.withSpan('traced step')),
      )
    } finally {
      await exported.dispose()
      await collector.close()
    }
    const emitted = collector.loggedEvents()
    const failure = emitted.find((event) => event['message'] === 'engine failed')?.['failure']
    expect(failure).toMatchObject({name: 'Error', message: 'sent by [REDACTED]'})
    expect(emitted.find((event) => event['message'] === 'both steps failed')).toMatchObject({
      error: {
        name: 'EvlogError',
        message: 'both steps failed',
        cause: {name: 'Error', message: 'the first step failed'},
        suppressed: [{name: 'Error', message: 'the second step died'}],
      },
    })
    const attempts = emitted.find((event) => event['message'] === 'retries failed')?.['request']
    expect(attempts).toMatchObject({attempts: [{name: 'Error', message: 'retry for [REDACTED]'}]})
    expect(emitted.find((event) => event['message'] === 'looped')).toMatchObject({
      loop: {owner: '[REDACTED]', self: '[Circular]'},
      visits: {first: {city: 'Paris'}, second: {city: 'Paris'}},
    })
    const tracedStep = collector.spans().find((span) => span.name === 'traced step')
    expect(tracedStep).toBeDefined()
    expect(emitted.find((event) => event['message'] === 'inside a traced step')).toMatchObject({
      traceId: tracedStep?.traceId,
      spanId: tracedStep?.spanId,
    })
    const logs = collector.logBodies().join('\n')
    expect(logs).toContain('sign-in refused')
    expect(logs).not.toContain('hunter2')
    expect(logs).not.toContain('ada@example.com')
  })
})
