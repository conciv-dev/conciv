import {Context, Logger, References} from 'effect'
import * as LogSettings from './log-settings.js'
import {UnitPrefix} from './unit.js'

export function logContext(
  from: Context.Context<LogSettings.Interface>,
  owner: string,
): Context.Context<LogSettings.Interface> {
  return Context.make(Logger.CurrentLoggers, Context.get(from, Logger.CurrentLoggers)).pipe(
    Context.add(References.MinimumLogLevel, Context.get(from, References.MinimumLogLevel)),
    Context.add(LogSettings.Service, Context.get(from, LogSettings.Service)),
    Context.add(UnitPrefix, owner),
  )
}
