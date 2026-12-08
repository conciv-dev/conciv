import {parse, printHelp, printVersion} from '@bomb.sh/router'
import {z} from 'zod'
import {ToolCommandSignatureSchema} from '@conciv/protocol'
import {SessionId} from '@conciv/types/chat-types'
import {LogLevelSchema, type EffectiveLogs} from '@conciv/types/config-types'
import {projectLogs} from '@conciv/home/log-settings'
import {routeFailure} from './arguments.js'
import {readableOutput, writeFailure, writeOutcome} from './envelope.js'
import {plainLog} from '@internal/log'
import {startEvlogConsole, stderrWrite} from '@internal/log/server'
import {readHandler} from './router/handler.js'
import type {main} from './main.js'
import {runRpc, type CliTarget} from './request.js'
import {cliErrors} from '@conciv/errors'

const CatalogSchema = z.array(ToolCommandSignatureSchema)

const TAB_FLAG = '--tab'

const LOG_LEVEL_FLAG = '--log-level'

const LOG_REDACT_FLAG = '--log-redact'

const VERBOSE_FLAG = '--verbose'

const JSON_FLAG = '--json'

const TabModelSchema = z.object({tab: SessionId.optional()}).loose()

const ModelsSchema = z.record(z.string(), TabModelSchema)

type Parsed = ReturnType<typeof parse<typeof main>>

export async function runCli(app: typeof main, argv: string[]): Promise<number> {
  try {
    const logs = flaggedLogs(argv, projectLogs({root: process.cwd(), env: process.env}))
    startEvlogConsole({silent: true})
    const tab = SessionId.safeParse(readFlag(argv, TAB_FLAG)).data ?? null
    const target: CliTarget = {tab, log: plainLog(stderrWrite('conciv-cli', () => logs))}
    const result = await settle(parse(app, {argv}), target)
    if (!result.ok) throw await routeFailure(result)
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
    const tabs = Object.values(ModelsSchema.parse(result.models)).flatMap((routeModel) => routeModel.tab ?? [])
    if ((tabs[0] ?? null) !== tab || tabs.some((each) => each !== tab)) {
      throw cliErrors.TAB_REPEATED()
    }
    return await writeOutcome(Promise.resolve().then(() => run(result.model, target)))
  } catch (error) {
    return writeFailure(error, readableFailures(argv))
  }
}

async function settle(parsed: Parsed, target: CliTarget) {
  if (!('resume' in parsed)) return parsed
  return parsed.resume(CatalogSchema.parse(await liveCatalog(target)))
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

function readableFailures(argv: string[]): boolean {
  return readableOutput(readFlags(argv).includes(JSON_FLAG))
}

function flaggedLevel(argv: string[]): string | undefined {
  return readFlag(argv, LOG_LEVEL_FLAG) ?? (readFlags(argv).includes(VERBOSE_FLAG) ? 'debug' : undefined)
}

function flaggedLogs(argv: string[], saved: EffectiveLogs): Pick<EffectiveLogs, 'level' | 'redact'> {
  return {
    level: LogLevelSchema.safeParse(flaggedLevel(argv)).data ?? saved.level,
    redact: readFlags(argv).includes(LOG_REDACT_FLAG) || saved.redact,
  }
}
