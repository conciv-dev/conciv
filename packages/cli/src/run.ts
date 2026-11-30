import {parse, printHelp, printVersion} from '@bomb.sh/router'
import {z} from 'zod'
import {ToolCommandSignatureSchema} from '@conciv/protocol'
import {SessionId} from '@conciv/types/chat-types'
import {readLogLevel, type LogLevel} from '@conciv/types/config-types'
import {routeFailure} from '@internal/cli-kit/arguments'
import {writeFailure, writeOutcome} from '@internal/cli-kit/envelope'
import {readFailure} from '@internal/cli-kit/failure'
import {startCliLog} from '@internal/cli-kit/log'
import {readHandler, type CliTarget} from '@internal/cli-kit/handler'
import type {main} from './main.js'
import {runRpc} from './request.js'
import {cliErrors} from '@conciv/errors'

const ModelSchema = z.record(z.string(), z.unknown())

const CatalogSchema = z.array(ToolCommandSignatureSchema)

const TAB_FLAG = '--tab'

const LOG_LEVEL_FLAG = '--log-level'

const VERBOSE_FLAG = '--verbose'

const TabModelSchema = z.object({tab: SessionId.optional()}).loose()

const ModelsSchema = z.record(z.string(), TabModelSchema)

type Parsed = ReturnType<typeof parse<typeof main>>

type Settled = Exclude<Parsed, {resume: unknown}>

export async function runCli(app: typeof main, argv: string[]): Promise<number> {
  try {
    startCliLog(flaggedLogLevel(argv))
    const tab = SessionId.safeParse(readFlag(argv, TAB_FLAG)).data ?? null
    const result = await settle(parse(app, {argv}), {tab})
    if (!result.ok) throw await routeFailure(result, app.name)
    if (result.method === 'help') {
      console.log(printHelp(result))
      return 0
    }
    if (result.method === 'version') {
      console.log(printVersion(result))
      return 0
    }
    const run = readHandler(result.definition)
    if (run === null) throw cliErrors.NO_HANDLER({route: result.route})
    const model = ModelSchema.parse(result.model)
    const tabs = Object.values(ModelsSchema.parse(result.models)).flatMap((routeModel) => routeModel.tab ?? [])
    if ((tabs[0] ?? null) !== tab || tabs.some((each) => each !== tab)) {
      throw cliErrors.TAB_REPEATED()
    }
    return await writeOutcome(Promise.resolve().then(() => run(model, {tab})))
  } catch (error) {
    return writeFailure(readFailure(error))
  }
}

async function settle(parsed: Parsed, target: CliTarget): Promise<Settled> {
  if (!('resume' in parsed)) return parsed
  return settle(parsed.resume(CatalogSchema.parse(await liveCatalog(target))), target)
}

async function liveCatalog(target: CliTarget): Promise<unknown> {
  const outcome = await runRpc(target, (rpc) => rpc.registry.catalog(undefined))
  if (outcome.report !== 'json') throw cliErrors.EMPTY_CATALOG()
  return outcome.data
}

function readFlags(argv: string[]): string[] {
  const end = argv.indexOf('--')
  return end === -1 ? argv : argv.slice(0, end)
}

function readFlag(argv: string[], name: string): string | undefined {
  const flags = readFlags(argv)
  const index = flags.findIndex((arg) => arg === name || arg.startsWith(`${name}=`))
  const flag = flags[index]
  return flag === name ? flags[index + 1] : flag?.slice(name.length + 1)
}

function flaggedLogLevel(argv: string[]): LogLevel {
  const verbose = readFlags(argv).includes(VERBOSE_FLAG) ? 'debug' : undefined
  return readLogLevel({flag: readFlag(argv, LOG_LEVEL_FLAG) ?? verbose, env: process.env.CONCIV_LOG_LEVEL})
}
