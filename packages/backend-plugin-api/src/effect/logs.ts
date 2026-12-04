import type {Effect, Stream} from 'effect'
import type {EvlogError} from 'evlog'
import type {
  LogEvent,
  LogLevels,
  LogsAttributesInput,
  LogsAttributesOutput,
  LogsQueryInput,
  LogsQueryOutput,
} from '@conciv/protocol'

export interface LogsDomain {
  readonly query: (input: LogsQueryInput) => Effect.Effect<LogsQueryOutput, EvlogError>
  readonly attributes: (input: LogsAttributesInput) => Effect.Effect<LogsAttributesOutput, EvlogError>
  readonly tail: Stream.Stream<LogEvent>
  readonly level: Stream.Stream<Omit<LogLevels, 'dropped'>>
}
