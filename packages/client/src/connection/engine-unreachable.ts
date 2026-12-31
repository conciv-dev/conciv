import {EvlogError} from 'evlog'
import {ORPCError} from '@orpc/client'
import {contractCode} from '@conciv/protocol'
import {clientErrors, engineErrors} from '@conciv/errors'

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
  return error instanceof ORPCError && error.code === contractCode(engineErrors.UNAUTHORIZED)
}

export function reportFault(error: unknown): void {
  if (typeof reportError === 'function') reportError(error)
}
