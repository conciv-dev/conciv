import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {z} from 'zod'
import {HINT_KINDS, HintSchema, type Hint} from '../hints/hint.js'
import {RefSchema} from '../model/ref.js'

export const UnexpressibleSchema = z.strictObject({
  kind: z.enum(HINT_KINDS),
  target: RefSchema.nullable(),
  design: RefSchema.nullable(),
  reason: z.string().min(1),
})

export type Unexpressible = z.infer<typeof UnexpressibleSchema>

export type Expressible = {
  readonly hints: readonly Hint[]
  readonly unexpressible: readonly Unexpressible[]
}

const NONE = 0

const SAID_EXAMPLES = 5

const AT_THE_HINT = ''

const JOIN = '; '

const whereIn = (path: readonly PropertyKey[]): string => path.map((step) => String(step)).join('.')

const whyRefused = (error: z.ZodError): string =>
  error.issues
    .map((issue) => {
      const where = whereIn(issue.path)
      return where === AT_THE_HINT ? issue.message : `${where} ${issue.message}`
    })
    .join(JOIN)

const sayUnexpressed = (hint: Hint, error: z.ZodError): Unexpressible => ({
  kind: hint.kind,
  target: 'target' in hint ? hint.target : null,
  design: 'design' in hint ? hint.design : null,
  reason: `the vocabulary cannot express what this ${hint.kind} hint names: ${whyRefused(error)}`,
})

export const readExpressible = (hints: readonly Hint[]): Expressible => {
  const expressed: Hint[] = []
  const unexpressible: Unexpressible[] = []
  for (const hint of hints) {
    const read = HintSchema.safeParse(hint)
    if (read.success) expressed.push(read.data)
    else unexpressible.push(sayUnexpressed(hint, read.error))
  }
  return {hints: expressed, unexpressible}
}

export const unionOfUnexpressible = (
  grouped: readonly {readonly unexpressible: readonly Unexpressible[]}[],
): readonly Unexpressible[] => {
  const held = new Map<string, Unexpressible>()
  for (const one of grouped) for (const said of one.unexpressible) held.set(JSON.stringify(said), said)
  return [...held.values()]
}

export const sayUnexpressible = (said: readonly Unexpressible[]): Effect.Effect<void> => {
  const shown = said.slice(NONE, SAID_EXAMPLES)
  return said.length === NONE
    ? Effect.void
    : Log.warn('design read hints whose amounts the project vocabulary cannot express, and states them unexpressed', {
        unexpressible: said.length,
        kinds: shown.map((one) => one.kind),
        designs: shown.map((one) => one.design?.key ?? null),
        reasons: shown.map((one) => one.reason),
      })
}
