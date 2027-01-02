import {EvlogError} from 'evlog'

export function errorMessage(thrown: unknown, fallback?: string): string {
  return thrown instanceof Error ? thrown.message : (fallback ?? String(thrown))
}

export function declaredText(error: EvlogError): string {
  return error.code === undefined ? error.message : `${error.code}: ${error.message}`
}

export function formatCliError(error: unknown): string {
  if (!EvlogError.isEvlogError(error)) return errorMessage(error)
  const lines = [`${error.code}: ${error.message}`]
  if (error.why) lines.push(`why: ${error.why}`)
  if (error.fix) lines.push(`fix: ${error.fix}`)
  return lines.join('\n')
}
