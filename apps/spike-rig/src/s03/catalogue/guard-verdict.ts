import type {GuardVerdict} from './identifiers.js'

export type CompileLike =
  | {ok: true; warnings: {sensitive: readonly string[]}}
  | {ok: false; errors: readonly {code: string}[]}

export function guardVerdictFromCompile(result: CompileLike): GuardVerdict | undefined {
  if (!result.ok) return result.errors.some((error) => error.code === 'sensitive-block') ? 'block' : undefined
  return result.warnings.sensitive.length > 0 ? 'warn' : 'allow'
}
