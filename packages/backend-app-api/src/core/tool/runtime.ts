import {emptyInputJsonSchema, type ToolDefinition} from '../../ai/effect.js'
import {isRecord} from '../../util/record.js'
import {toolErrors} from '@conciv/errors'
import {BrowserTabId} from '@conciv/types/chat-types'
import * as Tool from '@conciv/protocol/schema/tool'
import type {StandardJSONSchemaV1, StandardSchemaV1} from '@standard-schema/spec'
import {Effect, JsonPointer, JsonSchema, Result, Schema, SchemaIssue, SchemaRepresentation} from 'effect'
import {z} from 'zod'
import {$ZodType, toJSONSchema} from 'zod/v4/core'
import {TAB_ID_DESCRIPTION} from '../tab.js'

type StandardValueSchema = Extract<Tool.ValueSchema, {readonly '~standard': unknown}>

const formatEffectIssues = SchemaIssue.makeFormatterStandardSchemaV1()

const codecFor = (schema: JsonSchema.JsonSchema) => Result.try(() => jsonSchema(schema)).pipe(Result.getOrUndefined)

export const definition = (tool: Tool.Info<Tool.ValueSchema, Tool.ValueSchema | undefined>): ToolDefinition => ({
  type: 'tool',
  name: effectiveName(tool),
  description: tool.description,
  inputSchema:
    tool.options?.inTab === true
      ? inTabInputJsonSchema(tool, inputJsonSchema(tool.input))
      : inputJsonSchema(tool.input),
  ...(tool.output === undefined ? {} : {outputSchema: outputJsonSchema(tool.output)}),
})

export const execute = (
  tool: Tool.Info<Tool.ValueSchema, Tool.ValueSchema | undefined>,
  input: unknown,
  context: Tool.Context,
) =>
  Effect.gen(function* () {
    const decoded = yield* decodeInput(tool, input)
    const result = yield* tool.execute(decoded, context).pipe(
      Effect.mapError((error: unknown) =>
        error instanceof globalThis.Error && Schema.is(Tool.Error)(error)
          ? error
          : Tool.makeError({
              message: error instanceof globalThis.Error ? error.message : String(error),
            }),
      ),
    )
    if (tool.output === undefined) {
      if ('output' in result) return yield* Effect.die('Tool result declared output without an output schema')
      return {
        output: undefined,
        content: normalizeContent(result.content),
        ...(result.metadata === undefined ? {} : {metadata: result.metadata}),
      }
    }
    if (!('output' in result))
      return yield* Effect.fail(Tool.makeError({message: 'Tool did not return its declared output'}))
    const output = yield* encodeOutput(tool.output, result.output)
    return {
      output,
      content: normalizeContent(result.content, output),
      ...(result.metadata === undefined ? {} : {metadata: result.metadata}),
    }
  })

const Placed = z.looseObject({tabId: BrowserTabId.optional()})

export const placement = (tool: Pick<Tool.Info, 'name' | 'options'>, value: unknown) => {
  if (!isRecord(value)) return Effect.succeed({tabId: undefined, input: value})
  const parsed = Placed.safeParse(value)
  if (!parsed.success)
    return Effect.fail(Tool.makeError({message: formatInputIssues(effectiveName(tool), parsed.error.issues, value)}))
  const {tabId, ...input} = parsed.data
  return Effect.succeed({tabId, input})
}

const decodeInput = (tool: Tool.Info<Tool.ValueSchema, Tool.ValueSchema | undefined>, value: unknown) =>
  Effect.gen(function* () {
    const result = yield* validateInput(tool.input, value)
    if (result.issues)
      return yield* Effect.fail(Tool.makeError({message: formatInputIssues(effectiveName(tool), result.issues, value)}))
    return result.value
  })

const validateInput = (schema: Tool.ValueSchema, value: unknown): Effect.Effect<StandardSchemaV1.Result<unknown>> => {
  if (isStandardSchema(schema)) return validateStandard(schema, value)
  return Effect.gen(function* () {
    const codec = Schema.isSchema(schema) ? schema : codecFor(schema)
    if (codec === undefined) return {value}
    return yield* Schema.decodeUnknownEffect(codec)(value, {errors: 'all'}).pipe(
      Effect.match({
        onFailure: (error) => formatEffectIssues(error.issue),
        onSuccess: (decoded) => ({value: decoded}),
      }),
    )
  })
}

const formatInputIssues = (tool: string, issues: ReadonlyArray<StandardSchemaV1.Issue>, value: unknown) => {
  const details = issues.slice(0, 5).map((issue) => {
    const path =
      issue.path?.reduce<string>((joined, segment) => {
        const key = typeof segment === 'object' ? segment.key : segment
        if (typeof key === 'number') return `${joined}[${key}]`
        return joined === '' ? String(key) : `${joined}.${String(key)}`
      }, '') || 'root'
    return `- ${path}: ${issue.message}`
  })
  if (issues.length > 5) details.push(`- ...and ${issues.length - 5} more ${issues.length === 6 ? 'issue' : 'issues'}`)
  return `Invalid arguments for tool "${tool}":\n${details.join('\n')}\n\nArguments provided:\n${JSON.stringify(value, null, 2)}\n\nUpdate the arguments and call the tool again.`
}

const jsonSchema = (schema: JsonSchema.JsonSchema) => {
  const draft =
    (typeof schema.$schema === 'string' && schema.$schema.includes('draft-07')) || 'definitions' in schema
      ? JsonSchema.fromSchemaDraft07(schema)
      : JsonSchema.fromSchemaDraft2020_12(schema)
  return Schema.make<Schema.Codec<unknown>>(SchemaRepresentation.fromJsonSchemaDocument(draft).ast)
}

const encodeOutput = (schema: Tool.ValueSchema, value: unknown) => {
  if (Schema.isSchema(schema))
    return Schema.encodeEffect(schema)(value).pipe(
      Effect.mapError((error) =>
        Tool.makeError({message: `Tool returned an invalid value for its output schema: ${error.message}`}),
      ),
    )
  if (isStandardSchema(schema))
    return validateStandard(schema, value).pipe(
      Effect.flatMap((result) =>
        result.issues
          ? Effect.fail(
              Tool.makeError({
                message: `Tool returned an invalid value for its output schema: ${result.issues.map((issue) => issue.message).join(', ')}`,
              }),
            )
          : Effect.succeed(result.value),
      ),
    )
  return Schema.decodeUnknownEffect(Schema.Json)(value).pipe(
    Effect.mapError((error) =>
      Tool.makeError({message: `Tool returned a non-JSON value for its output schema: ${error.message}`}),
    ),
  )
}

const isStandardSchema = (schema: Tool.ValueSchema): schema is StandardValueSchema =>
  typeof schema === 'object' && schema !== null && '~standard' in schema

const isStandardJSONSchema = (schema: StandardSchemaV1): schema is StandardSchemaV1 & StandardJSONSchemaV1 =>
  'jsonSchema' in schema['~standard']

const validateStandard = (schema: StandardSchemaV1, value: unknown): Effect.Effect<StandardSchemaV1.Result<unknown>> =>
  Effect.gen(function* () {
    const result = yield* Effect.try({try: () => schema['~standard'].validate(value), catch: (error) => error})
    return result instanceof Promise ? yield* Effect.tryPromise({try: () => result, catch: (error) => error}) : result
  }).pipe(
    Effect.match({
      onFailure: (error) => ({issues: [{message: error instanceof Error ? error.message : String(error)}]}),
      onSuccess: (result) => result,
    }),
  )

const inputJsonSchema = (schema: Tool.ValueSchema): JsonSchema.JsonSchema => {
  if (schema === undefined || schema === null) return {}
  if (isStandardSchema(schema)) return standardJsonSchema(schema, 'input')
  if (!Schema.isSchema(schema)) return schema
  return emptyInputJsonSchema(schema) ?? toJsonSchema(schema)
}

const inTabInputJsonSchema = (
  tool: Pick<Tool.Info, 'name' | 'options'>,
  schema: JsonSchema.JsonSchema,
): JsonSchema.JsonSchema => {
  const {anyOf} = schema
  if (Array.isArray(anyOf))
    return {...schema, anyOf: anyOf.map((member) => inTabInputJsonSchema(tool, isRecord(member) ? member : {}))}
  if (schema.type !== 'object') throw toolErrors.IN_TAB_INPUT_NOT_OBJECT({id: effectiveName(tool)})
  const {$schema: _, ...tabId} = toJSONSchema(BrowserTabId.describe(TAB_ID_DESCRIPTION), {target: 'draft-2020-12'})
  return {
    ...schema,
    properties: {...(isRecord(schema.properties) ? schema.properties : {}), tabId},
    ...(typeof schema.maxProperties === 'number' ? {maxProperties: schema.maxProperties + 1} : {}),
  }
}

const outputJsonSchema = (schema: Tool.ValueSchema): JsonSchema.JsonSchema => {
  if (isStandardSchema(schema)) return standardJsonSchema(schema, 'output')
  return Schema.isSchema(schema) ? toJsonSchema(schema) : schema
}

const standardJsonSchema = (schema: StandardSchemaV1, io: 'input' | 'output'): JsonSchema.JsonSchema => {
  if (isStandardJSONSchema(schema)) return schema['~standard'].jsonSchema[io]({target: 'draft-2020-12'})
  if (schema instanceof $ZodType) return toJSONSchema(schema, {target: 'draft-2020-12', io})
  throw toolErrors.SCHEMA_NOT_CONVERTIBLE({vendor: schema['~standard'].vendor})
}

const toJsonSchema = (schema: Schema.Top): JsonSchema.JsonSchema => {
  const document = Schema.toJsonSchemaDocument(schema, {onExcessProperty: 'error'})
  const normalized = flattenAllOf(
    Object.keys(document.definitions).length === 0
      ? document.schema
      : {...document.schema, $defs: document.definitions},
  )
  return dropDefinitionsIfResolved(inlineLocalReferences(normalized)) as JsonSchema.JsonSchema
}

const flattenAllOf = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(flattenAllOf)
  if (typeof value !== 'object' || value === null) return value

  const integer = 'type' in value && value.type === 'integer'
  const schema = Object.fromEntries(
    Object.entries(value)
      .filter(
        ([key, item]) =>
          !integer ||
          !(
            (key === 'minimum' && item === Number.MIN_SAFE_INTEGER) ||
            (key === 'maximum' && item === Number.MAX_SAFE_INTEGER)
          ),
      )
      .map(([key, item]) => [key, flattenAllOf(item)]),
  )
  if (!Array.isArray(schema.allOf) || !schema.allOf.every(isRecord) || !canFlattenAllOf(schema.allOf, schema))
    return schema
  const {allOf, ...rest} = schema
  return flattenAllOf({...Object.assign({}, ...allOf), ...rest})
}

const canFlattenAllOf = (allOf: ReadonlyArray<Record<string, unknown>>, parent: Record<string, unknown>) => {
  const keys = new Set(Object.keys(parent).filter((key) => key !== 'allOf'))
  return allOf.every((item) =>
    Object.keys(item).every((key) => {
      if (keys.has(key)) return false
      keys.add(key)
      return true
    }),
  )
}

const inlineLocalReferences = (
  value: unknown,
  definitions?: Record<string, unknown>,
  seen = new Set<string>(),
): unknown => {
  if (Array.isArray(value)) return value.map((item) => inlineLocalReferences(item, definitions, seen))
  if (!isRecord(value)) return value

  const localDefinitions = definitions ?? (isRecord(value.$defs) ? value.$defs : undefined)
  if (typeof value.$ref === 'string' && localDefinitions) {
    const tokens = JsonPointer.parseUriFragment(value.$ref)
    const name = tokens?.length === 2 && tokens[0] === '$defs' ? tokens[1] : undefined
    if (name && !seen.has(name)) {
      const target = localDefinitions[name]
      if (target) {
        const {$ref: _, ...rest} = value
        const resolvedTarget = inlineLocalReferences(target, localDefinitions, new Set(seen).add(name))
        const resolvedSiblings = inlineLocalReferences(rest, localDefinitions, seen)
        if (!isRecord(resolvedTarget) || !isRecord(resolvedSiblings)) return resolvedTarget
        if (canMergeRecords(resolvedTarget, resolvedSiblings)) return {...resolvedTarget, ...resolvedSiblings}
        return {allOf: [resolvedTarget, resolvedSiblings]}
      }
    }
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, inlineLocalReferences(item, localDefinitions, seen)]),
  )
}

const canMergeRecords = (left: Record<string, unknown>, right: Record<string, unknown>) =>
  Object.keys(left).every((key) => !(key in right))

const dropDefinitionsIfResolved = (value: unknown): unknown => {
  if (!isRecord(value) || hasLocalReference(value)) return value
  const {$defs: _, ...rest} = value
  return rest
}

const hasLocalReference = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(hasLocalReference)
  if (!isRecord(value)) return false
  if (typeof value.$ref === 'string' && value.$ref.startsWith('#/$defs/')) return true
  return Object.values(value).some(hasLocalReference)
}

export const normalizeContent = (value: string | ReadonlyArray<Tool.Content> | undefined, output?: unknown) => {
  if (typeof value === 'string') return [{type: 'text' as const, text: value}]
  if (value !== undefined && value.length > 0) return [...value]
  return [{type: 'text' as const, text: stringify(output)}]
}

export const stringify = (value: unknown) => {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

export const normalizedName = (tool: Pick<Tool.Info, 'name'>) => tool.name.replace(/[^a-zA-Z0-9_-]/g, '_')

export const effectiveName = (tool: Pick<Tool.Info, 'name' | 'options'>) =>
  tool.options?.namespace === undefined
    ? normalizedName(tool)
    : `${tool.options.namespace.replaceAll('.', '_')}_${normalizedName(tool)}`
