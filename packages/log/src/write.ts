import type {LogLevel} from 'evlog'

export type EvlogWrite = (level: LogLevel, fields: Readonly<Record<string, unknown>>) => void
