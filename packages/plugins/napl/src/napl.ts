import {Effect} from 'effect'
import {z} from 'zod'
import {Tool} from '@conciv/backend-plugin-api'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import {SpecContextInputSchema, SpecContextOutputSchema, SpecRecordOutputSchema} from './contracts/tools.js'
import {createNaplDriver, DEFAULT_TIMEOUT_MS} from './driver.js'
import {readSpecContext, recordSpec, SpecRecordToolInputSchema} from './spec.js'

const SPEC_NAMESPACE = 'spec'
const DIRECT = {namespace: SPEC_NAMESPACE, codemode: false}

const NaplOptionsSchema = z.looseObject({
  bin: z.string().min(1).optional(),
  timeoutMs: z.number().int().positive().optional(),
})

function toolFailure(error: unknown): Tool.Error {
  return Tool.toolError({message: error instanceof Error ? error.message : String(error)})
}

export default Plugin.define({
  id: 'napl',
  effect: (ctx) =>
    Effect.gen(function* () {
      const options = NaplOptionsSchema.parse(ctx.options)
      const directory = ctx.location.directory
      const napl = createNaplDriver({
        bin: options.bin ?? process.env.NAPL_BIN ?? 'napl',
        cwd: directory,
        timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      })
      yield* ctx.tool.transform((editor) => {
        editor.namespace({
          name: SPEC_NAMESPACE,
          description:
            'The napl specification of this workspace: read its prompt, check that an edit is recorded consistently.',
        })
        editor.add({
          name: 'context',
          description:
            'Read the specification of a napl module: its prompt text and its sections. Line numbers are 1-based body lines of the prompt, the same numbers spec_record claims use.',
          input: SpecContextInputSchema,
          output: SpecContextOutputSchema,
          options: DIRECT,
          execute: (input) =>
            Effect.tryPromise({
              try: async () => ({output: await readSpecContext(napl, directory, input)}),
              catch: toolFailure,
            }),
        })
        editor.add({
          name: 'record',
          description:
            "Check that an edit of the prompt and its generated file are recorded consistently. attribution is one entry per claim napl lists as not carried across the edit, or a complete map as long as the record; never the surviving claims with one dropped, which napl refuses. On a deletion, re-anchor the deleted sentence's claim with a one-entry map instead of dropping it. It runs napl add --check, never commits, and reports checked or refused with napl's outcome.",
          input: SpecRecordToolInputSchema,
          output: SpecRecordOutputSchema,
          options: DIRECT,
          execute: (input) =>
            Effect.tryPromise({
              try: async () => {
                const {output, detail} = await recordSpec(napl, directory, input)
                const refusal = detail === undefined ? [] : [{type: 'text' as const, text: `napl refused: ${detail}`}]
                return {output, content: refusal}
              },
              catch: toolFailure,
            }),
        })
      })
    }),
})
