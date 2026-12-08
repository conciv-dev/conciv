import {log as evlog} from 'evlog'
import type {LogFailure, LogFields} from './effect-api.js'

function failureFields(message: string, failure: LogFailure | undefined): LogFields {
  if (failure === undefined) return {message}
  const {cause, ...fields} = failure
  return cause === undefined ? {message, ...fields} : {message, ...fields, error: cause}
}

function trace(message: string, fields?: LogFields): void {
  evlog.trace({message, ...fields})
}

function debug(message: string, fields?: LogFields): void {
  evlog.debug({message, ...fields})
}

function info(message: string, fields?: LogFields): void {
  evlog.info({message, ...fields})
}

function warn(message: string, fields?: LogFields): void {
  evlog.warn({message, ...fields})
}

function error(message: string, failure?: LogFailure): void {
  evlog.error(failureFields(message, failure))
}

function fatal(message: string, failure?: LogFailure): void {
  evlog.fatal(failureFields(message, failure))
}

export const log = {trace, debug, info, warn, error, fatal}
