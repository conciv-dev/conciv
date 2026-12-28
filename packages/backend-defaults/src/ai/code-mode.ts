import {Cause, Context, Effect, Exit, Fiber, Layer} from 'effect'
import {z} from 'zod'
import {EvlogError} from 'evlog'
import {uniq} from 'es-toolkit'
import {
  CapabilityRegistry,
  convertSchemaToJsonSchema,
  createCapability,
  isStandardSchema,
  parseWithStandardSchema,
  type Capability,
  type DebugConfig,
  type JSONSchema,
  type SchemaInput,
  type ToolExecutionContext,
  type ToolResultOutcome,
} from '@tanstack/ai'
import {createCodeMode, createCodeModeTool, jsonSchemaToTypeScript, type CodeModeTool} from '@tanstack/ai-code-mode'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {CallId} from '@conciv/protocol/schema/tool'
import {
  codeModeActivity,
  codeModeCallEvent,
  codeModeErrorEvent,
  codeModeResultEvent,
  codeModeRowId,
  type CodeModeProgram,
} from '@conciv/types/chat-event-types'
import {ChatContentPartSchema, type ChatContentPart} from '@conciv/types/chat-types'
import type {ChatTool} from '@conciv/types/chat-tool-types'
import {CODE_MODE_EXTERNAL_PREFIX, CODE_MODE_TIMEOUT_MS} from '@conciv/types/chat-types'
import {quickJSThreadDriver, type CodeDriver} from './quickjs-thread.js'
import type {EngineRuntime} from '../engine/lib/logging.js'
import {isApprovalDenied} from './approval-denied.js'
import {engineErrors, engineRuntimeErrors, causeFrom, aiErrors, SECRET_REFUSAL} from '@conciv/errors'
import {inSpan, type Tracer} from './spans.js'
import {safeStringify} from '@conciv/protocol'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import {defineTool} from '@conciv/types/chat-tool-types'
import {
  handedOffReply,
  waitedReply,
  WaitJobsInputSchema,
  WAIT_JOBS_DESCRIPTION,
  WAIT_JOBS_TOOL_NAME,
  type CodeModeJob,
  type CodeModeOutcome,
  type CodeModeWait,
  type ProgramEmit,
  type ProgramSink,
} from '../code-mode-job.js'
import {HarnessCallSchema} from './tool-bridge-server.js'
import {Log} from '@internal/log'

const QUICKJS_MEMORY_LIMIT_MB = 256

const QUICKJS_MAX_STACK_BYTES = 2 * 1024 * 1024

const Driver = Context.Service<CodeDriver | null>('@conciv/QuickJSDriver')

export function loadIsolateDriver(runtime: EngineRuntime): CodeDriver | null {
  try {
    return quickJSThreadDriver(
      {timeout: CODE_MODE_TIMEOUT_MS, memoryLimit: QUICKJS_MEMORY_LIMIT_MB, maxStackSize: QUICKJS_MAX_STACK_BYTES},
      runtime,
    )
  } catch (error) {
    runtime.logInUnit(
      'codemode.run',
      Log.error('[ai] the code mode driver failed to start', {
        driver: '@tanstack/ai-isolate-quickjs',
        cause: engineRuntimeErrors.WORKER_START_FAILED(causeFrom(error)),
      }),
    )
    return null
  }
}

export const scopedIsolateDriver = Effect.fn('CodeMode.loadIsolateDriver')(function* (runtime: EngineRuntime) {
  const pool = Layer.effect(
    Driver,
    Effect.acquireRelease(
      Effect.sync(() => loadIsolateDriver(runtime)),
      (driver) =>
        driver === null
          ? Effect.void
          : driver.close().pipe(Effect.catch((cause) => Log.error('The QuickJS pool could not be released.', {cause}))),
    ),
  )
  return Context.get(yield* Layer.build(pool), Driver)
})

export function stoppedWith(driver: CodeDriver, signal: AbortSignal, runtime: EngineRuntime): CodeDriver {
  return {
    ...driver,
    createContext: async (config) => {
      const context = await driver.createContext(config)
      const stop = () =>
        void context
          .dispose()
          .catch((error: unknown) =>
            runtime.logInUnit('codemode.run', Log.error('[ai] stopping a code mode program failed', {cause: error})),
          )
      signal.addEventListener('abort', stop, {once: true})
      if (signal.aborted) stop()
      return {
        execute: (code, options) => context.execute(code, options),
        dispose: () => {
          signal.removeEventListener('abort', stop)
          return context.dispose()
        },
      }
    },
  }
}

export function tracedDriver(driver: CodeDriver, tracer: Tracer | undefined): CodeDriver {
  if (tracer === undefined) return driver
  return {
    ...driver,
    createContext: async (config) => {
      const context = await inSpan(tracer, 'CodeMode.createContext', {}, () => driver.createContext(config))
      return {
        execute: (code, options) =>
          inSpan(tracer, 'CodeMode.isolateRun', {'conciv.code.bindings': Object.keys(config.bindings).length}, () =>
            context.execute(code, options),
          ),
        dispose: () => inSpan(tracer, 'CodeMode.disposeContext', {}, () => context.dispose()),
      }
    },
  }
}

function isServerTool(tool: ChatTool): tool is CodeModeTool {
  return '__toolSide' in tool && tool.__toolSide === 'server'
}

type RunProgram = (args: unknown, context?: ToolContext) => Effect.Effect<unknown, EvlogError>
export type CodeModeTools = {
  runProgram: RunProgram
  tools: ChatTool[]
  preface: string
  execute: ChatTool
  discover: ChatTool | null
}

const SANDBOX_PREFACE = `## Code Execution Tool

You have access to \`execute_typescript\` which runs TypeScript code in a sandboxed environment.

### When to Use

Use \`execute_typescript\` when you need to:
- Process data with loops, conditionals, or complex logic
- Make multiple API calls in parallel (Promise.all)
- Transform, filter, or aggregate data
- Perform calculations or data analysis

For simple operations, prefer calling tools directly.

### Important Notes

- All \`external_*\` calls are async - always use \`await\`
- Return a value to pass results back to you. The tool returns \`{ success, result, logs, error }\`, where \`result\` is the value your code returned
- Use \`console.log()\` for debugging (logs are captured)
- The sandbox is isolated - no network access or file system
- Each execution is independent (no shared state between calls)
`

type ToolContext = Parameters<NonNullable<ChatTool['execute']>>[1]

function withResult(tool: ChatTool, shape: (value: unknown) => unknown): ChatTool {
  const execute = tool.execute
  if (!execute) return tool
  return {...tool, execute: async (args: unknown, context?: ToolContext) => shape(await execute(args, context))}
}

export type CodeModeJobBinding = {
  run: CodeModeJob
  wait: CodeModeWait
  sessionID: SessionId
  browserTabId: BrowserTabId | null
}

function executeOutcome(value: unknown): CodeModeOutcome {
  const parsed = ExecuteResultSchema.safeParse(value)
  if (!parsed.success) return {text: 'The script returned an invalid execution result', failed: true}
  const logs = parsed.data.logs ?? []
  const notes = (parsed.data.files ?? []).flatMap((part) => (part.type === 'text' ? [part.content] : []))
  const images = (parsed.data.files ?? []).filter((part) => part.type !== 'text').length
  const shown = images === 0 ? notes : [...notes, `${images} file(s) the script returned are not shown here`]
  const body = parsed.data.success
    ? {result: parsed.data.result, logs}
    : {error: parsed.data.error ?? {message: 'the script failed'}, logs}
  return {text: [safeStringify(body), ...shown].join('\n'), failed: !parsed.data.success}
}

function readCallId(context: ToolContext | undefined): string | null {
  return context?.toolCallId ?? HarnessCallSchema.safeParse(context?.context).data?.harnessToolCallId ?? null
}

function programEmit(context: ToolContext | undefined): ProgramEmit | null {
  const emitActivity = context?.emitActivity
  if (emitActivity === undefined) return null
  return (program: CodeModeProgram) => emitActivity(codeModeActivity, codeModeRowId(program.job), program)
}

function reporting(context: ToolContext | undefined, signal: AbortSignal, report: ProgramSink): ToolContext {
  const emit = context?.emitCustomEvent
  const emitCustomEvent: ToolExecutionContext['emitCustomEvent'] = (name, value, options) => {
    if (!report(name, value) || deniedCall(name, value)) emit?.(name, value, options)
  }
  return {...context, abortSignal: signal, emitCustomEvent}
}

function deniedCall(name: string, value: unknown): boolean {
  return codeModeErrorEvent.read(name, value)?.outcome === 'denied'
}

function named(value: unknown, id: string): unknown {
  return isRecord(value) ? {...value, job: id} : value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asJob(
  tool: ChatTool,
  job: CodeModeJobBinding | null,
  runProgram: RunProgram,
  runtime: EngineRuntime,
): ChatTool {
  const execute = tool.execute
  if (!execute || job === null) return tool
  return {
    ...tool,
    execute: async (args: unknown, context?: ToolContext) => {
      const stopped = () => {
        context?.setResultMetadata?.({conciv: {stopped: true}})
        return {success: false, error: {message: aiErrors.TOOL_STOPPED({name: tool.name}).message}, logs: []}
      }
      const exit = await runtime.runUnitExit(
        'codemode.run',
        job.run({
          sessionID: job.sessionID,
          caller: {origin: 'chat', client: null, clientSession: null, browserTabId: job.browserTabId},
          callId: readCallId(context),
          signal: context?.abortSignal,
          run: (signal, report) => runProgram(args, reporting(context, signal, report)),
          outcome: executeOutcome,
          handedOff: (id) => ({success: true, result: handedOffReply(id), logs: []}),
          stopped,
          named,
          emit: programEmit(context),
        }),
        {signal: context?.abortSignal},
      )
      if (Exit.isSuccess(exit)) return exit.value
      if (Cause.hasInterruptsOnly(exit.cause)) return stopped()
      throw Cause.squash(exit.cause)
    },
  }
}

function waitJobsTool(job: CodeModeJobBinding, runtime: EngineRuntime): ChatTool {
  return defineTool({
    name: WAIT_JOBS_TOOL_NAME,
    description: WAIT_JOBS_DESCRIPTION,
    inputSchema: WaitJobsInputSchema,
  }).server(async (input, context) =>
    waitedReply(
      await runtime.runInCurrentUnit(
        job.wait(
          job.sessionID,
          input.jobs,
          {origin: 'chat', client: null, clientSession: null, browserTabId: null},
          programEmit(context),
        ),
        {signal: context?.abortSignal},
      ),
    ),
  )
}

const FailedRunSchema = z.object({success: z.literal(false), error: z.object({message: z.string()})})

export function readSecretRefusal(result: unknown): string | null {
  const failed = FailedRunSchema.safeParse(result)
  return failed.success && failed.data.error.message.includes(SECRET_REFUSAL) ? failed.data.error.message : null
}

function typeText(schema: Record<string, unknown>, name: string): string {
  const rendered = jsonSchemaToTypeScript(schema, name)
  const prefix = `interface ${rendered.name} `
  return rendered.declaration.startsWith(prefix) ? rendered.declaration.slice(prefix.length) : rendered.name
}

export function nestedInput(schema: SchemaInput, target: {tab: JSONSchema; session: JSONSchema}): JSONSchema {
  const input = convertSchemaToJsonSchema(schema) ?? {type: 'object', properties: {}}
  return {type: 'object', properties: {...target, input}, required: ['input']}
}

export function describeSchemas(
  input: SchemaInput,
  output: SchemaInput | undefined,
): {input: string; parameters: string[]; output: string} {
  const inputSchema = convertSchemaToJsonSchema(input) ?? {type: 'object', properties: {}}
  const outputSchema = output === undefined ? undefined : convertSchemaToJsonSchema(output)
  return {
    input: typeText({...inputSchema}, 'Input'),
    parameters: Object.keys(inputSchema.properties ?? {}),
    output: outputSchema === undefined ? 'unknown' : typeText({...outputSchema}, 'Output'),
  }
}

export const CodeFilesCapability =
  createCapability<(files: readonly ChatContentPart[], text: readonly string[]) => void>()('conciv.code-mode-files')

export const CodeFailureCapability = createCapability<(code: string) => void>()('conciv.code-mode-failure')

type CallParts = {files: ChatContentPart[]; text: string[]; code?: string}

const [, provideCodeFiles] = CodeFilesCapability
const [, provideCodeFailure] = CodeFailureCapability

type ChildTool = {tool: CodeModeTool; converted: CodeModeTool}

function convertedSchemas(tool: CodeModeTool): ChildTool {
  return {
    tool,
    converted: {
      ...tool,
      inputSchema: convertSchemaToJsonSchema(tool.inputSchema),
      outputSchema: convertSchemaToJsonSchema(tool.outputSchema),
    },
  }
}

function childContext(parts: CallParts): Pick<NonNullable<ToolContext>, 'getOptional'> {
  const scope = {capabilities: new CapabilityRegistry()}
  provideCodeFailure(scope, (code) => {
    parts.code = code
  })
  provideCodeFiles(scope, (files, text) => {
    parts.files.push(...files)
    parts.text.push(...text)
  })
  return {getOptional: <Value>(capability: Capability<Value>) => capability[0](scope, {optional: true})}
}

function childCall(
  {tool, converted}: ChildTool,
  secrets: ReadonlyMap<string, string>,
  run: CallParts[],
  tracer: Tracer | undefined,
  ids: Maker,
): CodeModeTool {
  const execute = tool.execute
  if (!execute) return tool
  const callTool = runChildCall(tool, execute, secrets, run, ids)
  return {
    ...converted,
    execute: (args, context) =>
      inSpan(tracer, 'CodeMode.toolCall', {'conciv.tool.name': tool.name}, () => callTool(args, context)),
  }
}

function runChildCall(
  tool: CodeModeTool,
  execute: NonNullable<CodeModeTool['execute']>,
  secrets: ReadonlyMap<string, string>,
  run: CallParts[],
  ids: Maker,
) {
  return async (args: unknown, context?: ToolContext): Promise<unknown> => {
    const callId = CallId.make('call_' + ids.ascending())
    const parts: CallParts = {files: [], text: []}
    run.push(parts)
    context?.emitCustomEvent(codeModeCallEvent.name, {callId, function: tool.name, args})
    try {
      const parameter = secrets.get(`${CODE_MODE_EXTERNAL_PREFIX}${tool.name}`)
      if (parameter !== undefined) {
        throw aiErrors.SECRET_PARAMETER({tool: tool.name, parameter})
      }
      const input = validated(tool.inputSchema, args, `Input validation failed for tool ${tool.name}`)
      const output: unknown = await execute(
        input,
        context === undefined ? undefined : {...context, toolCallId: callId, ...childContext(parts)},
      )
      const result = validated(tool.outputSchema, output, `Output validation failed for tool ${tool.name}`)
      context?.emitCustomEvent(codeModeResultEvent.name, {callId, result: cardResult(result, parts.files)})
      return result
    } catch (error) {
      context?.emitCustomEvent(codeModeErrorEvent.name, {
        callId,
        error: error instanceof Error ? error.message : String(error),
        ...(parts.code === undefined ? {} : {code: parts.code}),
        ...childOutcome(error),
      })
      throw error
    }
  }
}

function childOutcome(error: unknown): {outcome?: ToolResultOutcome} {
  if (isApprovalDenied(error)) return {outcome: 'denied'}
  if (isStopped(error)) return {outcome: 'cancelled'}
  return {}
}

export function stoppableTool(tool: ChatTool, signal: AbortSignal): ChatTool {
  const execute = tool.execute
  if (!execute) return tool
  return {
    ...tool,
    execute: async (args: unknown, context?: ToolExecutionContext) => {
      const abortSignal = context?.abortSignal ? AbortSignal.any([signal, context.abortSignal]) : signal
      try {
        if (abortSignal.aborted) throw aiErrors.TOOL_STOPPED({name: tool.name})
        return await execute(args, {...context, abortSignal})
      } catch (error) {
        if (isStopped(error, abortSignal)) context?.setResultMetadata?.({conciv: {stopped: true}})
        throw error
      }
    },
  }
}

function isStopped(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted && (error === signal.reason || (error instanceof Error && error.name === 'AbortError')))
    return true
  if (!(error instanceof Error)) return false
  if (EvlogError.isEvlogError(error) && error.code === aiErrors.TOOL_STOPPED.code) return true
  return isStopped(error.cause)
}

function cardResult(result: unknown, files: readonly ChatContentPart[]): unknown {
  if (files.length === 0) return result
  const text =
    result === null ? [] : [{type: 'text', content: typeof result === 'string' ? result : JSON.stringify(result)}]
  return [...text, ...files]
}

function validated(schema: SchemaInput | undefined, value: unknown, failure: string): unknown {
  if (schema === undefined || !isStandardSchema(schema)) return value
  try {
    return parseWithStandardSchema(schema, value)
  } catch (error) {
    throw aiErrors.SCHEMA_INVALID({
      failure,
      reason: error instanceof Error ? error.message : 'Validation failed',
      ...causeFrom(error),
    })
  }
}

export const DISCOVER_DESCRIPTION =
  'Return the full TypeScript signature, description and declared errors of named sandbox capabilities. Pass toolNames: the external_* capability names listed for execute_typescript (the external_ prefix is optional). Call this as its own tool call before writing execute_typescript code that uses those capabilities; it is not available inside the sandbox.'

const SEARCH_DESCRIPTION = 'Search available tools'

const DiscoveryResultSchema = z.looseObject({
  tools: z.array(z.looseObject({description: z.string(), typeStub: z.string()})),
})

function withoutRepeatedDescriptions(value: unknown) {
  const result = DiscoveryResultSchema.parse(value)
  for (const tool of result.tools) {
    tool.typeStub = tool.typeStub.replace(`/** ${tool.description} */\ndeclare function `, 'declare function ')
  }
  return result
}

const ProgramInputSchema = z.object({typescriptCode: z.string()})

const ExecuteResultSchema = z.object({
  success: z.boolean(),
  result: z.unknown().optional(),
  logs: z.array(z.string()).optional(),
  error: z
    .object({
      message: z.string(),
      name: z.string().optional(),
      line: z.number().optional(),
      stack: z.string().optional(),
    })
    .optional(),
  files: z.array(ChatContentPartSchema).optional(),
  job: z.string().optional(),
})

export type CodeModeToolsInput = {
  driver: CodeDriver
  tools: readonly ChatTool[]
  search: ((input: unknown) => Promise<unknown>) | null
  shapeResult: (value: unknown) => unknown
  debug: DebugConfig
  tracer: Tracer | undefined
  ids: Maker
  timeoutMs?: number
  job?: CodeModeJobBinding | null
}

export function codeModeTools({
  driver,
  tools,
  search,
  shapeResult,
  debug,
  tracer,
  ids,
  timeoutMs = CODE_MODE_TIMEOUT_MS,
  job = null,
}: CodeModeToolsInput): CodeModeTools | null {
  const serverTools = tools.filter(isServerTool).map(convertedSchemas)
  if (serverTools.length === 0) return null
  const secrets = new Map<string, string>()
  const config = {
    driver,
    timeout: timeoutMs,
    debug,
    onSecretParameter: (found: {toolName: string; paramPath: string[]}) =>
      secrets.set(found.toolName, found.paramPath.join('.')),
    ...(search === null
      ? {}
      : {
          getSnippetBindings: async () => ({
            search: {
              name: 'search',
              description: SEARCH_DESCRIPTION,
              inputSchema: {type: 'object'},
              execute: (input: unknown) => search(input),
            },
          }),
        }),
  }
  const codeMode = createCodeMode({
    ...config,
    tools: serverTools.map((tool) => childCall(tool, secrets, [], tracer, ids)),
    lazyToolsConfig: {includeDescription: 'first-sentence'},
  })
  const runProgram = Effect.fn('CodeMode.execute')(function* (args: unknown, context?: ToolContext) {
    yield* Effect.annotateCurrentSpan({'conciv.tool.call.id': context?.toolCallId ?? ''})
    const ended = yield* Effect.acquireRelease(
      Effect.sync(() => new AbortController()),
      (controller) => Effect.sync(() => controller.abort()),
    )
    const caller = context?.abortSignal
    const abortSignal = caller === undefined ? ended.signal : AbortSignal.any([caller, ended.signal])
    const run: CallParts[] = []
    const failed = (cause: unknown) =>
      EvlogError.isEvlogError(cause) && cause.code ? cause : engineErrors.PROGRAM_RUN_FAILED(causeFrom(cause))
    const {execute} = yield* Effect.try({
      try: () =>
        createCodeModeTool({...config, tools: serverTools.map((each) => childCall(each, secrets, run, tracer, ids))}),
      catch: failed,
    })
    if (!execute) return yield* Effect.fail(aiErrors.CODE_MODE_UNAVAILABLE())
    const input = yield* Effect.try({try: () => ProgramInputSchema.parse(args), catch: failed})
    const execution = yield* Effect.tryPromise({
      try: async () => execute(input, {...context, abortSignal}),
      catch: failed,
    }).pipe(Effect.forkScoped({startImmediately: true}))
    const output = yield* Fiber.join(execution).pipe(
      Effect.onInterrupt(() =>
        Effect.sync(() => ended.abort()).pipe(
          Effect.andThen(Fiber.await(execution)),
          Effect.timeoutOption('2 seconds'),
        ),
      ),
    )
    const result = yield* Effect.try({try: () => ExecuteResultSchema.parse(output), catch: failed})
    const notes = uniq(run.flatMap((parts) => parts.text)).map((content): ChatContentPart => ({type: 'text', content}))
    const files = [...notes, ...run.flatMap((parts) => parts.files)]
    return files.length === 0 ? result : {...result, files}
  }, Effect.scoped)
  const program: ChatTool = {
    ...codeMode.tool,
    outputSchema: ExecuteResultSchema,
    execute: (args: unknown, context?: ToolContext) => driver.runtime.runInCurrentUnit(runProgram(args, context)),
  }
  const execute = withResult(asJob(program, job, runProgram, driver.runtime), shapeResult)
  const discover =
    codeMode.discoveryTool === null
      ? null
      : withResult({...codeMode.discoveryTool, description: DISCOVER_DESCRIPTION}, withoutRepeatedDescriptions)
  const wait = job === null ? [] : [withResult(waitJobsTool(job, driver.runtime), shapeResult)]
  return {
    tools: [...(discover === null ? [execute] : [execute, discover]), ...wait],
    preface: SANDBOX_PREFACE,
    runProgram,
    execute,
    discover,
  }
}
