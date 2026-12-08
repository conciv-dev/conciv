import type {LogFailure, LogFields} from './effect-api.js'
import {writeGlobal, type EvlogWrite} from './effect-log.js'

export type PlainLog = {
  readonly trace: (message: string, fields?: LogFields) => void
  readonly debug: (message: string, fields?: LogFields) => void
  readonly info: (message: string, fields?: LogFields) => void
  readonly warn: (message: string, fields?: LogFields) => void
  readonly error: (message: string, failure?: LogFailure) => void
  readonly fatal: (message: string, failure?: LogFailure) => void
}

function failureFields(message: string, failure: LogFailure | undefined): LogFields {
  if (failure === undefined) return {message}
  const {cause, ...fields} = failure
  return cause === undefined ? {message, ...fields} : {message, ...fields, error: cause}
}

export function plainLog(write: EvlogWrite): PlainLog {
  return {
    trace: (message, fields) => write('trace', {message, ...fields}),
    debug: (message, fields) => write('debug', {message, ...fields}),
    info: (message, fields) => write('info', {message, ...fields}),
    warn: (message, fields) => write('warn', {message, ...fields}),
    error: (message, failure) => write('error', failureFields(message, failure)),
    fatal: (message, failure) => write('fatal', failureFields(message, failure)),
  }
}

export const log = plainLog(writeGlobal)
