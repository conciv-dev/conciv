import {parse, printHelp, printVersion} from '@bomb.sh/router'
import {z} from 'zod'
import {routeFailure} from '@internal/cli-kit/arguments'
import {writeFailure, writeOutcome} from '@internal/cli-kit/envelope'
import {readFailure} from '@internal/cli-kit/failure'
import {readHandler} from '@internal/cli-kit/handler'
import {startCliLog} from '@internal/cli-kit/log'
import {flaggedLogLevel} from '@internal/cli-kit/log-flags'
import {cliErrors} from '@conciv/errors'
import type {main} from './main.js'

const ModelSchema = z.record(z.string(), z.unknown())

export async function runCli(app: typeof main, argv: string[]): Promise<number> {
  try {
    startCliLog(flaggedLogLevel(argv))
    const result = parse(app, {argv})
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
    return await writeOutcome(Promise.resolve().then(() => run(model, {tab: null})))
  } catch (error) {
    return writeFailure(readFailure(error))
  }
}
