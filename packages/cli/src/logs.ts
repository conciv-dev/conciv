import {z} from 'zod'
import {argument, command, description, name, option, schema, toggle, type ModelOf} from '@bomb.sh/router'
import {LogLevelSchema, type LogLevel} from '@conciv/types/config-types'
import type {EngineClient} from '@conciv/client'
import {envelopeFlag, type CliOutcome} from './envelope.js'
import {runRpc, type CliTarget} from './request.js'
import {handler} from './router/handler.js'

const ScopeSchema = z.enum(['engine', 'widget', 'all'])

async function currentLevels(rpc: EngineClient): Promise<unknown> {
  const levels = await rpc.logs.level()
  const first = await levels.next()
  await levels.return()
  return first.value
}

function setLevel(rpc: EngineClient, level: LogLevel, scope: z.infer<typeof ScopeSchema>): Promise<unknown> {
  return rpc.logs.setLevel({level, scope})
}

const levelCommand = handler(
  command(
    name('level'),
    description('Print the engine and widget log levels, or set them.'),
    argument(
      name('level'),
      description('off, error, warn, info, debug or trace; omit it to print the levels'),
      schema(LogLevelSchema.optional()),
    ),
    option(name('scope'), description('engine, widget or all (the default)'), schema(ScopeSchema.optional())),
    envelopeFlag,
  ),
  ({level, scope}, target) =>
    runRpc(target, (rpc) => (level === undefined ? currentLevels(rpc) : setLevel(rpc, level, scope ?? 'all'))),
)

const EventLevelSchema = z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])

async function followLogs(target: CliTarget, model: QueryModel): Promise<CliOutcome> {
  await runRpc(target, async (rpc) => {
    const level = model.level === undefined ? undefined : [model.level]
    for await (const event of await rpc.logs.tail({level})) process.stdout.write(`${JSON.stringify(event)}\n`)
  })
  return {report: 'none', code: 0}
}

function queryLogs(target: CliTarget, model: QueryModel): Promise<CliOutcome> {
  const level = model.level === undefined ? undefined : [model.level]
  return runRpc(target, (rpc) => rpc.logs.query({level, since: model.since, text: model.grep, limit: 200}))
}

const cleanupCommand = handler(
  command(
    name('cleanup'),
    description('Delete the stored logs older than the retention (logRetention, 7d by default) now.'),
    envelopeFlag,
  ),
  (_model, target) => runRpc(target, (rpc) => rpc.logs.cleanup()),
)

const logsCommand = command(
  name('logs'),
  description('Read the logs the conciv engine stored, newest first; switch or clean them with the subcommands.'),
  option(name('level'), description('only events at this level'), schema(EventLevelSchema.optional())),
  option(name('since'), description('only events at or after this ISO time'), schema(z.string().optional())),
  option(
    name('grep'),
    description('only events whose message or fields contain this text'),
    schema(z.string().optional()),
  ),
  toggle(name('follow'), description('print new events as JSON lines as they are stored, until stopped')),
  envelopeFlag,
  levelCommand,
  cleanupCommand,
)

type QueryModel = ModelOf<typeof logsCommand>

export const logsRoute = handler(logsCommand, (model, target) =>
  model.follow ? followLogs(target, model) : queryLogs(target, model),
)
