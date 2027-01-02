import type {Log} from 'evlog'
import {EvlogError} from 'evlog'
import {clientErrors, engineErrors} from '@conciv/errors'
import {contractCode, isContractError} from '@conciv/protocol'

export const EVENT_STREAM_ENDED_MESSAGE = 'The engine ended the event stream.'
export const CONNECTION_DISPOSED_MESSAGE = 'The engine connection was disposed.'
export const SOCKET_NOT_OPEN_MESSAGE = 'Cannot send message, WebSocket is not open.'
export const CONNECTION_CLOSED_MESSAGE = 'The engine connection closed before the call was answered.'

export type EngineUnreachable = EvlogError

export function engineUnreachable(message: string): EngineUnreachable {
  return clientErrors.ENGINE_UNREACHABLE({message})
}

export function isEngineUnreachable(value: unknown): value is EngineUnreachable {
  return EvlogError.isEvlogError(value) && value.code === clientErrors.ENGINE_UNREACHABLE.code
}

export function unauthorized(error: unknown): boolean {
  return isContractError(contractCode(engineErrors.UNAUTHORIZED), error)
}

export function reportFault(log: Log | undefined, event: Readonly<Record<string, unknown>>): void {
  if (log === undefined) return
  try {
    log.error({...event})
  } catch {
    return
  }
}

export function reportDebug(log: Log | undefined, event: Readonly<Record<string, unknown>>): void {
  if (log === undefined) return
  try {
    log.debug({...event})
  } catch {
    return
  }
}
