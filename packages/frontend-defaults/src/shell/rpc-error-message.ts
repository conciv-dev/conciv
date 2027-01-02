import {EvlogError} from 'evlog'
import {ORPCError} from '@orpc/client'
import {engineErrors} from '@conciv/errors'
import {contractCode} from '@conciv/protocol'
import {isReachabilityError} from '@conciv/client/solid'

export const SESSION_NOT_FOUND_MESSAGE = 'This session no longer exists.'

export type RpcErrorClassification = {
  message: string
  fix: string | undefined
  transportFailure: boolean
}

export function errorFix(error: unknown): string | undefined {
  if (EvlogError.isEvlogError(error)) return error.fix
  if (!(error instanceof ORPCError)) return undefined
  const detail: unknown = error.data
  if (typeof detail !== 'object' || detail === null || !('fix' in detail)) return undefined
  return typeof detail.fix === 'string' ? detail.fix : undefined
}

export function classifyRpcError(
  error: unknown,
  transportMessage: string,
  genericMessage: string,
): RpcErrorClassification {
  const transportFailure = isReachabilityError(error)
  if (transportFailure) return {message: transportMessage, fix: undefined, transportFailure}
  const message = error instanceof Error && error.message.length > 0 ? error.message : genericMessage
  return {message, fix: errorFix(error), transportFailure}
}

export function rpcErrorCode(error: unknown): string | null {
  if (error instanceof ORPCError) return error.code
  return EvlogError.isEvlogError(error) ? (error.code ?? null) : null
}

const SESSION_GONE_CODES: readonly string[] = [contractCode(engineErrors.NOT_FOUND), contractCode(engineErrors.DELETED)]

export function sessionGone(error: unknown): boolean {
  const code = rpcErrorCode(error)
  return code !== null && SESSION_GONE_CODES.includes(code)
}
