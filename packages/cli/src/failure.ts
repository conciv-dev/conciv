import {z} from 'zod'
import {cliErrors} from '@conciv/errors'
import {isCatalogError} from '@conciv/protocol'
import {createError, type EvlogError} from 'evlog'

type EnvelopeError = {
  kind: 'user' | 'unexpected'
  message: string
  hint?: string
  code?: string
  type?: string
  data?: unknown
  position?: number
  end?: number
  stack?: string
}

const BUG_HINT = 'this looks like a bug: please report it at https://github.com/conciv-dev/conciv/issues'

export type RpcFields = {code: string; type?: string; data?: unknown; position?: number; end?: number}

export type Rejection = {rpc: RpcFields; where?: string}

const ThrownSchema = z.object({message: z.string(), stack: z.string().optional()})

function catalogHint(error: EvlogError): string | undefined {
  return error.fix ?? (error.status < 500 ? undefined : BUG_HINT)
}

function catalogEnvelope(error: EvlogError): EnvelopeError {
  const hint = catalogHint(error)
  return {
    kind: error.status < 500 ? 'user' : 'unexpected',
    message: error.message,
    ...(hint === undefined ? {} : {hint}),
    ...(isRejected(error) ? error.internal.rpc : {}),
  }
}

function isCliFailure(error: unknown): error is EvlogError {
  return isCatalogError(cliErrors._prefix, error)
}

export function isRejected(error: unknown): error is EvlogError & {internal: Rejection} {
  return isCliFailure(error) && error.code === cliErrors.RPC_REJECTED.code && error.internal !== undefined
}

export function readableFailure(error: unknown): EvlogError {
  if (isRejected(error)) {
    const {message, why, fix, link} = error
    return createError({code: error.internal.rpc.code, message, why, fix, link})
  }
  if (isCliFailure(error)) {
    const fix = catalogHint(error)
    if (fix === error.fix) return error
    return createError({code: error.code, message: error.message, why: error.why, fix, link: error.link})
  }
  return createError({message: readFailure(error).message, fix: BUG_HINT})
}

export function readFailure(error: unknown): EnvelopeError {
  if (isCliFailure(error)) return catalogEnvelope(error)
  const thrown = ThrownSchema.safeParse(error)
  if (!thrown.success) return {kind: 'unexpected', message: String(error), hint: BUG_HINT}
  return {kind: 'unexpected', message: thrown.data.message, hint: BUG_HINT, stack: thrown.data.stack}
}
