import type {AnyRoute, ModelOf} from '@bomb.sh/router'
import type {CliOutcome} from '../envelope.js'
import type {CliTarget} from '../request.js'

type Run<Model> = (model: Model, target: CliTarget) => Promise<CliOutcome> | CliOutcome

type Handler = Run<object>

export function handler<R extends AnyRoute>(route: R, run: Run<ModelOf<R>>): R & {run: Run<ModelOf<R>>} {
  return {...route, run}
}

export function readHandler(definition: AnyRoute): Handler | null {
  const run: unknown = Reflect.get(definition, 'run')
  return isHandler(run) ? run : null
}

function isHandler(value: unknown): value is Handler {
  return typeof value === 'function'
}
