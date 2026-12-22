const DECLARED_ENFORCE = /\benforce\s*:\s*(['"])(pre|post)\1/u

export type Enforce = 'pre' | 'post'

export function declaredEnforce(source: string): Enforce | undefined {
  const declared = DECLARED_ENFORCE.exec(source)?.[2]

  return declared === 'pre' || declared === 'post' ? declared : undefined
}

export function evaluatedAfter(enforce: Enforce | undefined): number {
  if (enforce === 'pre') return 0

  return enforce === 'post' ? 2 : 1
}
