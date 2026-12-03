import type {Effect, Stream} from 'effect'
import type {EvlogError} from 'evlog'
import type {
  LogEvent,
  LogsAttributesInput,
  LogsAttributesOutput,
  LogsQueryInput,
  LogsQueryOutput,
} from '@conciv/protocol'
import type {LogLevel} from '@conciv/types/config-types'

export interface LogsDomain {
  readonly query: (input: LogsQueryInput) => Effect.Effect<LogsQueryOutput, EvlogError>
  readonly attributes: (input: LogsAttributesInput) => Effect.Effect<LogsAttributesOutput, EvlogError>
  readonly tail: Stream.Stream<LogEvent>
  readonly level: Stream.Stream<{readonly engine: LogLevel; readonly widget: LogLevel}>
}
