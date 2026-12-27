import * as Tool from '@conciv/protocol/schema/tool'
import {Effect} from 'effect'
import type {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'

const FIRST = 0

const ONE_MORE = 1

const NOTHING_ELSE = 0

const AT_THE_ROOT = 'the answer itself'

const REFUSED_NOTHING =
  'the answer was refused and the schema named no reason, which is a defect in zod or in this call of it'

const NO_REVISION = 'this call holds no revision at that point, so nothing it wrote is named here'

export const toolFailure = (error: DesignError) =>
  Effect.fail(Tool.toolError({message: error.message, error, metadata: {code: error.code, fix: error.fix}}))

const sayWhereItBroke = (path: readonly PropertyKey[]): string =>
  path.length === NOTHING_ELSE ? AT_THE_ROOT : path.map(String).join('.')

const sayWhatBroke = (issues: readonly z.core.$ZodIssue[]): string => {
  const first = issues[FIRST]
  if (first === undefined) return REFUSED_NOTHING
  const rest = issues.length - ONE_MORE
  const more = rest === NOTHING_ELSE ? '' : `, and ${String(rest)} more it refused the same answer for`
  return `at ${sayWhereItBroke(first.path)}, ${first.message}${more}`
}

const sayWhatItWrote = (revision: string | null): string =>
  revision === null ? NO_REVISION : `revision ${revision} and the rows and pictures it names are already written`

export const parsedAnswer = <Value>(input: {
  readonly schema: z.ZodType<Value>
  readonly answer: unknown
  readonly tool: string
  readonly wrote: string | null
}): Effect.Effect<Value, DesignError> => {
  const read = input.schema.safeParse(input.answer)
  if (read.success) return Effect.succeed(read.data)
  return Effect.fail(
    designErrors.ANSWER_REFUSED({
      tool: input.tool,
      broke: sayWhatBroke(read.error.issues),
      wrote: sayWhatItWrote(input.wrote),
    }),
  )
}
