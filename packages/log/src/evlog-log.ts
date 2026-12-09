import type {Log, LogLevel} from 'evlog'
import type {EvlogWrite} from './effect-log.js'

export function evlogLog(write: EvlogWrite): Log {
  const method =
    (level: LogLevel) =>
    (first: string | Error | Record<string, unknown>, message?: unknown, ...args: unknown[]): void => {
      if (first instanceof Error) write(level, {error: first})
      else if (typeof first !== 'string') write(level, first)
      else if (message === undefined) write(level, {tag: 'log', message: first})
      else write(level, {tag: first, message: [message, ...args].join(' ')})
    }
  return {
    trace: method('trace'),
    debug: method('debug'),
    info: method('info'),
    warn: method('warn'),
    error: method('error'),
    fatal: method('fatal'),
  }
}
