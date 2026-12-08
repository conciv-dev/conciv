import {Context, Logger, References} from 'effect'

export function logContext(from: Context.Context<never>): Context.Context<never> {
  return Context.make(Logger.CurrentLoggers, Context.get(from, Logger.CurrentLoggers)).pipe(
    Context.add(References.MinimumLogLevel, Context.get(from, References.MinimumLogLevel)),
  )
}
