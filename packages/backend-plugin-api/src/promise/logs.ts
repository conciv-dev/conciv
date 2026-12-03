import type {LogEvent, LogsQueryInput, LogsQueryOutput} from '@conciv/protocol'
import type {LogLevel} from '@conciv/types/config-types'

export interface LogsDomain {
  readonly query: (input: LogsQueryInput) => Promise<LogsQueryOutput>
  readonly tail: AsyncIterable<LogEvent>
  readonly level: AsyncIterable<{readonly engine: LogLevel; readonly widget: LogLevel}>
}
