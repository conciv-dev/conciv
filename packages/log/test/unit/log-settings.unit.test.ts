import {Effect} from 'effect'
import {createRequestLogger, type LogLevel, type WideEvent} from 'evlog'
import {describe, expect, it} from 'vitest'
import {effectiveLogs, type EffectiveLogs} from '@conciv/types/config-types'
import {Log} from '../../src/index.js'
import {engineLogLayer, LogSettings, startEvlogConsole, unit} from '../../src/server/index.js'

describe('in a production process, a unit is a row only when it has something to say at the engine level, masked only by the engine', () => {
  const lines = {
    debug: Log.debug('a debug line'),
    email: Log.info('a line for ada@example.com'),
    info: Log.info('an info line'),
    warn: Log.warn('a warn line'),
    error: Log.error('an error line', {cause: new Error('the disk is full')}),
  }
  const inProductionProcess = it.extend<{productionProcess: void}>({
    productionProcess: [
      async ({task: _task}, use) => {
        const previous = process.env['NODE_ENV']
        process.env['NODE_ENV'] = 'production'
        startEvlogConsole({silent: true})
        await use()
        if (previous === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV')
        else process.env['NODE_ENV'] = previous
      },
      {auto: true},
    ],
  })
  inProductionProcess.for<{
    engine: EffectiveLogs['level']
    logs: (keyof typeof lines)[]
    stored: {level: LogLevel; entries: string[]}[]
  }>([
    {engine: 'info', logs: [], stored: []},
    {engine: 'info', logs: ['debug'], stored: []},
    {engine: 'debug', logs: ['debug'], stored: [{level: 'info', entries: ['a debug line']}]},
    {engine: 'info', logs: ['debug', 'info'], stored: [{level: 'info', entries: ['an info line']}]},
    {engine: 'warn', logs: ['info'], stored: []},
    {engine: 'warn', logs: ['info', 'warn'], stored: [{level: 'warn', entries: ['a warn line']}]},
    {engine: 'error', logs: ['warn'], stored: []},
    {engine: 'error', logs: ['warn', 'error'], stored: [{level: 'error', entries: []}]},
    {engine: 'off', logs: ['error'], stored: []},
    {engine: 'info', logs: ['email'], stored: [{level: 'info', entries: ['a line for ada@example.com']}]},
  ])('at $engine, a unit that logs $logs stores $stored', async ({engine, logs, stored}) => {
    const events: WideEvent[] = []
    await Effect.runPromise(
      Effect.forEach(logs, (line) => lines[line], {discard: true}).pipe(
        unit('job.run'),
        Effect.provide(
          engineLogLayer({
            otlp: {},
            app: {client: 'conciv', version: 'test', channel: 'test'},
            run: 'test-run',
            logs: effectiveLogs({env: {level: engine}, project: {}, global: {}, config: {}}),
            store: Effect.succeed(() => undefined),
            logDrain: (context) => events.push(context.event),
          }),
        ),
      ),
    )
    expect(
      events.map((event) => ({
        level: event.level,
        entries: (Array.isArray(event['requestLogs']) ? event['requestLogs'] : []).map(
          (entry: {message: string}) => entry.message,
        ),
      })),
    ).toEqual(stored)
  })
})

describe('an rpc call is judged by its level only', () => {
  it.for<{engine: EffectiveLogs['level']; warned: boolean; kept: boolean}>([
    {engine: 'info', warned: false, kept: true},
    {engine: 'warn', warned: false, kept: false},
    {engine: 'warn', warned: true, kept: true},
    {engine: 'error', warned: true, kept: false},
    {engine: 'off', warned: true, kept: false},
  ])('at $engine, a call that warned: $warned is kept: $kept', ({engine, warned, kept}) => {
    const call = createRequestLogger({method: 'POST', path: '/rpc/sessions/create'})
    if (warned) call.warn('the session list was stale')
    LogSettings.discardBelowLevel(call, effectiveLogs({env: {level: engine}, project: {}, global: {}, config: {}}))
    expect(call.emit() !== null).toBe(kept)
  })
})
