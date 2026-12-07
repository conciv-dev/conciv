import {once} from 'node:events'
import {z} from 'zod'
import {argument, command, description, name, option, schema, toggle, type ModelOf} from '@bomb.sh/router'
import {LogLevelSchema} from '@conciv/types/config-types'
import type {EngineClient} from '@conciv/client'
import {
  EventLevel,
  LogBucket,
  LogOrder,
  LogsAttributesInput,
  LogSource,
  LogsQueryInput,
  ROW_ORDER,
} from '@conciv/protocol'
import {cliErrors} from '@conciv/errors'
import {envelopeFlag, viewFlag, type CliOutcome} from './envelope.js'
import {present, renderFields, renderQuery} from './logs-view.js'
import {runRpc, type CliTarget} from './request.js'
import {handler} from './router/handler.js'

async function currentLevels(rpc: EngineClient): Promise<unknown> {
  const levels = await rpc.logs.level()
  const first = await levels.next()
  await levels.return()
  return first.value
}

async function saveForAllProjects(rpc: EngineClient, key: 'logLevel' | 'logRedact', value: unknown): Promise<unknown> {
  await rpc.settings.set({scope: 'global', namespace: 'conciv', key, value})
  return currentLevels(rpc)
}

const RedactSwitchSchema = z.enum(['on', 'off'])

const levelCommand = handler(
  command(
    name('level'),
    description(
      'Print the log level the engine and the widget keep and where it comes from, or save it for all projects (the logLevel setting).',
    ),
    argument(
      name('level'),
      description('off, error, warn, info, debug or trace; omit it to print the level'),
      schema(LogLevelSchema.optional()),
    ),
    envelopeFlag,
  ),
  ({level}, target) =>
    runRpc(target, (rpc) => (level === undefined ? currentLevels(rpc) : saveForAllProjects(rpc, 'logLevel', level))),
)

const redactCommand = handler(
  command(
    name('redact'),
    description(
      'Print whether conciv masks values in its logs and where that comes from, or save it for all projects (the logRedact setting): on or off.',
    ),
    argument(name('redact'), description('on or off; omit it to print it'), schema(RedactSwitchSchema.optional())),
    envelopeFlag,
  ),
  ({redact}, target) =>
    runRpc(target, (rpc) =>
      redact === undefined ? currentLevels(rpc) : saveForAllProjects(rpc, 'logRedact', redact === 'on'),
    ),
)

function either(options: readonly string[]): string {
  return new Intl.ListFormat('en', {type: 'disjunction'}).format(options)
}

const SortSchema = z
  .string()
  .transform((sort) => {
    const [by, dir = 'desc'] = sort.split(':')
    return {by, dir}
  })
  .pipe(LogOrder)

function limitRange(limit: z.ZodDefault<z.ZodNumber>): string {
  const bounds = limit.unwrap()
  return `${bounds.minValue}-${bounds.maxValue} (${limit.def.defaultValue} by default)`
}

const KeysSchema = z.string().transform((keys) => keys.split(',').map((key) => key.trim()))

const PREDICATE_HELP =
  'a CEL predicate over the log fields, e.g. \'level == "error" && data.plugin == "tanstack"\'; omit it for every event. A row missing a field the predicate reads does not match: require an optional data key with has(data.kind)'

async function followLogs(target: CliTarget, model: FollowModel): Promise<CliOutcome> {
  await runRpc(target, async (rpc) => {
    const level = model.level === undefined ? undefined : [model.level]
    for await (const event of await rpc.logs.tail({level, source: model.source}))
      if (!process.stdout.write(`${JSON.stringify(event)}\n`)) await once(process.stdout, 'drain')
  })
  return {report: 'none', code: 0}
}

const predicateArgument = argument(name('predicate'), description(PREDICATE_HELP), schema(z.string().optional()))

const sinceOption = option(
  name('since'),
  description('only events at or after this ISO-8601 time with an offset'),
  schema(z.string().optional()),
)

const untilOption = option(
  name('until'),
  description('only events at or before this ISO-8601 time with an offset'),
  schema(z.string().optional()),
)

const queryCommand = handler(
  command(
    name('query'),
    description(
      'Read the stored events a CEL predicate matches, newest first, or count them per --group-by and --bucket.',
    ),
    predicateArgument,
    sinceOption,
    untilOption,
    option(
      name('grep'),
      description('only events whose message or data text contains this, ignoring ASCII case'),
      schema(z.string().optional()),
    ),
    option(
      name('sort'),
      description(
        `${either(ROW_ORDER)}, then :asc or :desc (desc by default); count, bucket or a --group-by field for counts`,
      ),
      schema(SortSchema.optional()),
    ),
    option(
      name('limit'),
      description(`at most this many events or groups, ${limitRange(LogsQueryInput.shape.limit)}`),
      schema(z.int().optional()),
    ),
    option(
      name('cursor'),
      description('the next of the previous page, to read the page after it'),
      schema(z.string().optional()),
    ),
    option(
      name('groupBy'),
      description(
        'count events per these comma separated fields or data paths, e.g. --group-by level,data.kind; an event missing one counts in no group',
      ),
      schema(KeysSchema.optional()),
    ),
    option(
      name('bucket'),
      description(`count events per time bucket: ${either(LogBucket.options)}`),
      schema(LogBucket.optional()),
    ),
    viewFlag,
  ),
  (query, target) =>
    present(
      query.json,
      runRpc(
        target,
        (rpc) =>
          rpc.logs.query({
            where: query.predicate,
            since: query.since,
            until: query.until,
            text: query.grep,
            order: query.sort,
            limit: query.limit,
            cursor: query.cursor,
            groupBy: query.groupBy,
            bucket: query.bucket,
          }),
        query.predicate,
      ),
      renderQuery,
    ),
)

const fieldsCommand = handler(
  command(
    name('fields'),
    description("List the fields and data keys the matching events have, or one field's top values with --key."),
    predicateArgument,
    sinceOption,
    untilOption,
    option(name('key'), description('a field or data path, e.g. level or data.kind'), schema(z.string().optional())),
    option(
      name('limit'),
      description(`at most this many, ${limitRange(LogsAttributesInput.shape.limit)}`),
      schema(z.int().optional()),
    ),
    viewFlag,
  ),
  ({predicate, since, until, key, limit, json}, target) =>
    present(
      json,
      runRpc(target, (rpc) => rpc.logs.attributes({where: predicate, since, until, key, limit}), predicate),
      renderFields,
    ),
)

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
  description(
    'Print the newest stored events, or follow new ones with --follow; read them with a CEL predicate with query, list their fields with fields, and switch or clean them with level and cleanup.',
  ),
  option(name('level'), description('with --follow: only events at this level'), schema(EventLevel.optional())),
  option(
    name('source'),
    description(`with --follow: only ${either(LogSource.options)} events`),
    schema(LogSource.optional()),
  ),
  toggle(name('follow'), description('print new events as JSON lines as they are stored, until stopped')),
  viewFlag,
  queryCommand,
  levelCommand,
  redactCommand,
  fieldsCommand,
  cleanupCommand,
)

type FollowModel = ModelOf<typeof logsCommand>

export const logsRoute = handler(logsCommand, (model, target) => {
  if (model.follow) return followLogs(target, model)
  if (model.level !== undefined || model.source !== undefined)
    throw cliErrors.ARGUMENTS_INVALID({
      problems: '--level and --source apply to --follow; read stored logs with conciv logs query \'level == "error"\'',
    })
  return present(
    model.json,
    runRpc(target, (rpc) => rpc.logs.query({})),
    renderQuery,
  )
})
