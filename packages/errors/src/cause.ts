import {EvlogError} from 'evlog'

export function catalogError(cause: unknown): EvlogError | undefined {
  return EvlogError.isEvlogError(cause) && cause.code ? cause : undefined
}

export function errorCode(thrown: unknown): string | undefined {
  if (typeof thrown !== 'object' || thrown === null || !('code' in thrown)) return undefined
  return typeof thrown.code === 'string' && thrown.code.length > 0 ? thrown.code : undefined
}

function plainErrorCode(error: Error) {
  if (!('code' in error)) return undefined
  const {code} = error
  return typeof code === 'string' || typeof code === 'number' ? code : undefined
}

export function sameFailure(previous: unknown, cause: unknown): boolean {
  if (Object.is(previous, cause)) return true
  const previousCode = catalogError(previous)?.code
  const code = catalogError(cause)?.code
  if (previousCode || code) return previousCode === code
  return (
    previous instanceof Error &&
    cause instanceof Error &&
    previous.name === cause.name &&
    previous.message === cause.message &&
    plainErrorCode(previous) === plainErrorCode(cause)
  )
}

export function causeFrom(
  thrown: unknown,
  internal?: Record<string, unknown>,
): {cause: Error; internal?: Record<string, unknown>} | {internal: Record<string, unknown>} {
  return thrown instanceof Error ? {cause: thrown, internal} : {internal: {...internal, thrown}}
}
