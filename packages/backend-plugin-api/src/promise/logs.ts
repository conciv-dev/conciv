import type {
  LogEvent,
  LogsAttributesInput,
  LogsAttributesOutput,
  LogsQueryInput,
  LogsQueryOutput,
} from '@conciv/protocol'
import type {LogLevel} from '@conciv/types/config-types'

export interface LogsDomain {
  readonly query: (input: LogsQueryInput) => Promise<LogsQueryOutput>
  readonly attributes: (input: LogsAttributesInput) => Promise<LogsAttributesOutput>
  readonly tail: AsyncIterable<LogEvent>
  readonly level: AsyncIterable<{readonly engine: LogLevel; readonly widget: LogLevel}>
}
