import {once} from 'node:events'
import {z} from 'zod'
import {argument, command, description, name, option, schema, toggle} from '@bomb.sh/router'
import {LogLevelSchema, type LogLevel} from '@conciv/types/config-types'
import type {EngineClient} from '@conciv/client'
import {
  EventLevel,
  LogBucket,
  LogLevelScope,
  LogOrder,
  LogsAttributesInput,
  LogSource,
  LogsQueryInput,
  ROW_ORDER,
} from '@conciv/protocol'
import {cliErrors} from '@conciv/errors'
import {envelopeFlag, type CliOutcome} from './envelope.js'
import {runRpc, type CliTarget} from './request.js'
import {handler} from './router/handler.js'

const LevelModelSchema = z.object({level: LogLevelSchema.optional(), scope: LogLevelScope.optional()})

async function currentLevels(rpc: EngineClient): Promise<unknown> {
  const levels = await rpc.logs.level()
  const first = await levels.next()
  await levels.return()
  return first.value
}

function setLevel(rpc: EngineClient, level: LogLevel, scope: LogLevelScope): Promise<unknown> {
  return rpc.logs.setLevel({level, scope})
}

const levelCommand = command(
  name('level'),
  description('Print the engine and widget log levels, or set them.'),
  argument(
    name('level'),
    description('off, error, warn, info, debug or trace; omit it to print the levels'),
    schema(LogLevelSchema.optional()),
  ),
  option(
    name('scope'),
    description(`${either(LogLevelScope.options)} (the default)`),
    schema(LogLevelScope.optional()),
  ),
  envelopeFlag,
  handler((model, target) => {
    const {level, scope} = LevelModelSchema.parse(model)
    return runRpc(target, (rpc) => (level === undefined ? currentLevels(rpc) : setLevel(rpc, level, scope ?? 'all')))
  }),
)

function either(options: readonly string[]): string {
  return new Intl.ListFormat('en', {type: 'disjunction'}).format(options)
}

const SortSchema = z.preprocess((sort: string) => {
  const [by, dir = 'desc'] = sort.split(':')
  return {by, dir}
}, LogOrder)

function limitRange(limit: z.ZodDefault<z.ZodNumber>): string {
  const bounds = limit.unwrap()
  return `${bounds.minValue}-${bounds.maxValue} (${limit.def.defaultValue} by default)`
}

const KeysSchema = z.string().transform((keys) => keys.split(',').map((key) => key.trim()))

const PREDICATE_HELP =
  'a CEL predicate over the log fields, e.g. \'level == "error" && data.plugin == "tanstack"\'; omit it for every event. A row missing a field the predicate reads does not match: require an optional data key with has(data.kind)'

const QueryModelSchema = z.object({
  predicate: z.string().optional(),
  since: z.string().optional(),
  until: z.string().optional(),
  grep: z.string().optional(),
  sort: SortSchema.optional(),
  limit: z.int().optional(),
  cursor: z.string().optional(),
  groupBy: KeysSchema.optional(),
  bucket: LogBucket.optional(),
})

const FollowModelSchema = z.object({
  level: EventLevel.optional(),
  source: LogSource.optional(),
  follow: z.boolean(),
})

const FieldsModelSchema = z.object({
  predicate: z.string().optional(),
  since: z.string().optional(),
  until: z.string().optional(),
  key: z.string().optional(),
  limit: z.int().optional(),
})

async function followLogs(target: CliTarget, model: z.infer<typeof FollowModelSchema>): Promise<CliOutcome> {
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

const queryCommand = command(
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
    schema(z.string().optional()),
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
    schema(z.string().optional()),
  ),
  option(
    name('bucket'),
    description(`count events per time bucket: ${either(LogBucket.options)}`),
    schema(LogBucket.optional()),
  ),
  envelopeFlag,
  handler((model, target) => {
    const query = QueryModelSchema.parse(model)
    return runRpc(target, (rpc) =>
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
    )
  }),
)

const fieldsCommand = command(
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
  envelopeFlag,
  handler((model, target) => {
    const {predicate, since, until, key, limit} = FieldsModelSchema.parse(model)
    return runRpc(target, (rpc) => rpc.logs.attributes({where: predicate, since, until, key, limit}))
  }),
)

const cleanupCommand = command(
  name('cleanup'),
  description('Delete the stored logs older than the retention (logRetention, 7d by default) now.'),
  envelopeFlag,
  handler((_model, target) => runRpc(target, (rpc) => rpc.logs.cleanup())),
)

export const logsRoute = command(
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
  envelopeFlag,
  handler((model, target) => {
    const parsed = FollowModelSchema.parse(model)
    if (parsed.follow) return followLogs(target, parsed)
    if (parsed.level !== undefined || parsed.source !== undefined)
      throw cliErrors.ARGUMENTS_INVALID({
        problems:
          '--level and --source apply to --follow; read stored logs with conciv logs query \'level == "error"\'',
      })
    return runRpc(target, (rpc) => rpc.logs.query({}))
  }),
  queryCommand,
  levelCommand,
  fieldsCommand,
  cleanupCommand,
)
