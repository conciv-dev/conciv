import type {
  LogEvent,
  LogLevels,
  LogsAttributesInput,
  LogsAttributesOutput,
  LogsQueryInput,
  LogsQueryOutput,
} from '@conciv/protocol'

export interface LogsDomain {
  readonly query: (input: LogsQueryInput) => Promise<LogsQueryOutput>
  readonly attributes: (input: LogsAttributesInput) => Promise<LogsAttributesOutput>
  readonly tail: AsyncIterable<LogEvent>
  readonly level: AsyncIterable<Omit<LogLevels, 'dropped'>>
}
