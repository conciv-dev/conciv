import {z} from 'zod'

export function preference<Value>(schema: z.ZodType<Value>, fallback: NoInfer<Value>) {
  return {schema, fallback, layer: schema.optional().catch(undefined)}
}
