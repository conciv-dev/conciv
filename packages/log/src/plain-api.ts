import {log as evlog} from 'evlog'
import type {LogFailure, LogFields} from './effect-api.js'

function failureFields(message: string, failure: LogFailure | undefined): LogFields {
  if (failure === undefined) return {message}
  const {cause, ...fields} = failure
  return cause === undefined ? {message, ...fields} : {message, ...fields, error: cause}
}

export function trace(message: string, fields?: LogFields): void {
  evlog.trace({message, ...fields})
}

export function debug(message: string, fields?: LogFields): void {
  evlog.debug({message, ...fields})
}

export function info(message: string, fields?: LogFields): void {
  evlog.info({message, ...fields})
}

export function warn(message: string, fields?: LogFields): void {
  evlog.warn({message, ...fields})
}

export function error(message: string, failure?: LogFailure): void {
  evlog.error(failureFields(message, failure))
}

export function fatal(message: string, failure?: LogFailure): void {
  evlog.fatal(failureFields(message, failure))
}
