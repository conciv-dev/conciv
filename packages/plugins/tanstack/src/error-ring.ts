import type {AppError} from './rpc.js'

const CAPACITY = 50

const MESSAGE_MAX = 2_048

const STACK_MAX = 8_192

const EMPTY_LENGTH = JSON.stringify({errors: []}).length

export type ErrorRing = {
  readonly read: (budget: number) => {errors: AppError[]}
}

function readMessage(value: unknown, fallback: string): string {
  if (value instanceof Error) return value.message
  if (typeof value === 'string') return value
  return fallback
}

function readStack(value: unknown): string | null {
  if (value instanceof Error && typeof value.stack === 'string') return value.stack
  return null
}

function readRuntimeErrors(stored: ReadonlyArray<AppError>, budget: number): {errors: AppError[]} {
  const lengths = stored.map((error) => JSON.stringify(error).length + 1)
  const totals = lengths.reduceRight<number[]>((sums, length) => [length + (sums[0] ?? EMPTY_LENGTH - 1), ...sums], [])
  return {errors: stored.filter((_, index) => (totals[index] ?? 0) <= budget)}
}

export function createErrorRing(signal: AbortSignal): ErrorRing {
  const ring: {stored: ReadonlyArray<AppError>} = {stored: []}

  const push = (message: string, stack: string | null) => {
    const error: AppError = {
      kind: 'runtime',
      id: crypto.randomUUID(),
      message: message.slice(0, MESSAGE_MAX),
      stack: stack?.slice(0, STACK_MAX) ?? null,
      source: null,
      at: Date.now(),
    }
    ring.stored = [...ring.stored, error].slice(-CAPACITY)
  }

  window.addEventListener('error', (event) => push(event.message, readStack(event.error)), {signal})
  window.addEventListener(
    'unhandledrejection',
    (event) => push(readMessage(event.reason, 'Unhandled promise rejection'), readStack(event.reason)),
    {signal},
  )

  return {read: (budget) => readRuntimeErrors(ring.stored, budget)}
}
