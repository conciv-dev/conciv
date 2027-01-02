import {EvlogError} from 'evlog'

export function catalogError(cause: unknown): EvlogError | undefined {
  return EvlogError.isEvlogError(cause) && cause.code ? cause : undefined
}

export function errorCode(thrown: unknown): string | undefined {
  if (typeof thrown !== 'object' || thrown === null || !('code' in thrown)) return undefined
  return typeof thrown.code === 'string' && thrown.code.length > 0 ? thrown.code : undefined
}

export function causeFrom(
  thrown: unknown,
  internal?: Record<string, unknown>,
): {cause: Error; internal?: Record<string, unknown>} | {internal: Record<string, unknown>} {
  return thrown instanceof Error ? {cause: thrown, internal} : {internal: {...internal, thrown}}
}
