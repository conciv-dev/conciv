import {EvlogError} from 'evlog'

export function catalogError(cause: unknown): EvlogError | undefined {
  return EvlogError.isEvlogError(cause) && cause.code ? cause : undefined
}

export function causeFrom(
  thrown: unknown,
  internal?: Record<string, unknown>,
): {cause: Error; internal?: Record<string, unknown>} | {internal: Record<string, unknown>} {
  return thrown instanceof Error ? {cause: thrown, internal} : {internal: {...internal, thrown}}
}
