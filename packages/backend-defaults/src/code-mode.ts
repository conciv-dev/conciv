import {Script} from 'node:vm'
import {z} from 'zod'
import {Cause, Effect, Exit, Option, Result, Schema} from 'effect'
import type {UnitRuntime} from '@internal/log/server'
import {partition} from 'es-toolkit'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {EvlogError} from 'evlog'
import {approvalDenied, CodeFilesCapability, describeSchemas} from './ai.js'
import {CodeFailureCapability} from './ai/code-mode.js'
import {aiErrors, catalogError, causeFrom} from '@conciv/errors'
import {cappedValue, failureText, safeStringify} from '@conciv/protocol'
import {Agent, Permission, SessionSchema, Tool, ToolRuntime} from '@conciv/backend-app-api'
import * as CodeMode from './codemode/codemode.js'
import * as CodeModeCatalog from './core/codemode/catalog.js'
import * as CodeModeToolRuntime from './codemode/tool-runtime.js'
import {defineTool, type ChatTool} from '@conciv/types/chat-tool-types'
import {CODE_MODE_EXTERNAL_PREFIX, type BrowserTabId, type ChatContentPart} from '@conciv/types/chat-types'
import type {ToolRequest} from '@conciv/types/tool-call-types'
import type {ConcivServerTool} from './tools.js'

type SchemaInput = NonNullable<Parameters<typeof defineTool>[0]['inputSchema']>

type CodeNamespace = {name: string; description: string}

export type CodeCapability = {
  name: string
  path: string
  namespaces?: readonly CodeNamespace[]
  pinned?: true
  description: string
  direct?: true
  errors: {code: string; message: string}[]
  inputSchema: SchemaInput
  outputSchema?: SchemaInput
  execute: (input: unknown, request: ToolRequest) => Effect.Effect<CapabilityResult, EvlogError>
  unavailable?: EvlogError
}

export type CapabilityResult = {value: unknown; files: ChatContentPart[]; text: string[]}

export type ToolDomain = {snapshot: Tool.Snapshot; agent: Agent.Id; ids: Maker; permission: Permission.Interface}

const ATTACHED_FILE_TEXT = 'Attached document or image follows.'

const PLUGIN_TEXT_OUTPUT: SchemaInput = {type: ['string', 'null']}

function groupedPath(name: string, group: string | undefined): string {
  const prefix = group ?? name.split('_', 1)[0] ?? name
  return name.startsWith(`${prefix}_`) ? `${prefix}.${name.slice(prefix.length + 1)}` : name
}

export function assistCapabilities(tools: ConcivServerTool[]): CodeCapability[] {
  return tools.map((tool) => ({
    name: tool.name,
    path: groupedPath(tool.name, undefined),
    description: tool.description,
    errors: [],
    inputSchema: tool.inputSchema,
    execute: (input) => tool.execute(input).pipe(Effect.map((value) => ({value, files: [], text: []}))),
  }))
}

type EffectRun<R> = <A, E>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E>

type CurrentDomain<R> = (browserTabId: BrowserTabId | null) => Effect.Effect<ToolDomain, EvlogError, R>

function jsonSchemaOnly(schema: ReturnType<typeof ToolRuntime.definition>['inputSchema']): SchemaInput {
  return {...schema}
}

function waitForCancel(signal: AbortSignal): Effect.Effect<void> {
  return Effect.callback<void>((resume) => {
    const settle = () => resume(Effect.void)
    if (signal.aborted) return settle()
    signal.addEventListener('abort', settle, {once: true})
    return Effect.sync(() => signal.removeEventListener('abort', settle))
  })
}

function toolContext(request: ToolRequest, domain: ToolDomain): Tool.Call {
  const call = {
    sessionId: SessionSchema.Id.make(request.sessionId),
    agent: domain.agent,
    messageId: undefined,
    id: Tool.CallId.make(request.toolCallId ?? 'call_' + domain.ids.ascending()),
  }
  return {
    ...call,
    origin: request.origin,
    client: request.client,
    clientSession: request.clientSession,
    browserTabId: request.browserTabId,
    progress: () => Effect.void,
    permission: Permission.forCall(domain.permission, call),
    ...(request.signal === undefined ? {} : {cancel: waitForCancel(request.signal)}),
  }
}

const isToolError = Schema.is(Tool.Error)

type SessionError = {type: string; message: string}

function toSessionError(error: unknown): SessionError {
  if (Permission.isRefused(error)) return {type: 'permission.rejected', message: error.message}
  if (isToolError(error)) {
    if (error.error === undefined) return {type: 'tool.execution', message: error.message}
    const unwrapped = toSessionError(error.error)
    return unwrapped.message === '' ? {...unwrapped, type: 'tool.execution', message: error.message} : unwrapped
  }
  return {type: 'unknown', message: error instanceof Error ? error.message : String(error)}
}

function refusal(name: string, cause: Cause.Cause<Tool.Error | EvlogError>): unknown {
  if (Cause.hasInterruptsOnly(cause)) return aiErrors.TOOL_STOPPED({name})
  const defect = Cause.findDefect(cause)
  if (Result.isSuccess(defect)) return Permission.isDeclined(defect.success) ? approvalDenied(name) : defect.success
  const failure = Cause.findErrorOption(cause)
  if (Option.isSome(failure)) {
    if (EvlogError.isEvlogError(failure.value)) return failure.value
    if (Permission.isDeclined(failure.value.error)) return approvalDenied(name)
    const known = catalogError(failure.value.error)
    if (known) return known
    const {type, message} = toSessionError(failure.value)
    return aiErrors.TOOL_FAILED({message, internal: {type}})
  }
  return Cause.squash(cause)
}

function runTool<R>(
  name: string,
  run: EffectRun<R>,
  effect: Effect.Effect<Tool.NormalizedResult, Tool.Error | EvlogError, R>,
) {
  return run(effect).pipe(
    Effect.map((result) => ({
      value: resultValue(result),
      files: outputFiles(result.content),
      text: outputNotes(result),
    })),
    Effect.catchCause((cause) => {
      if (Cause.hasInterruptsOnly(cause)) return Effect.interrupt
      const error = refusal(name, cause)
      return Effect.fail(
        EvlogError.isEvlogError(error)
          ? error
          : aiErrors.TOOL_FAILED({message: failureText(error), ...causeFrom(error)}),
      )
    }),
  )
}

function outputFiles(content: Tool.NormalizedResult['content']): ChatContentPart[] {
  return content.flatMap((part): ChatContentPart[] => {
    if (part.type !== 'file') return []
    const prefix = `data:${part.mime};base64,`
    if (!part.uri.startsWith(prefix)) return []
    if (!part.mime.startsWith('image/')) return [{type: 'text', content: ATTACHED_FILE_TEXT}]
    return [{type: 'image', source: {type: 'data', value: part.uri.slice(prefix.length), mimeType: part.mime}}]
  })
}

function textParts(content: Tool.NormalizedResult['content']): string[] {
  return content.flatMap((part) => (part.type === 'text' ? [part.text] : []))
}

function outputNotes(result: Tool.NormalizedResult): string[] {
  if (result.output === undefined) return []
  const serialized = safeStringify(result.output)
  const echoed = typeof result.output === 'string' ? result.output : serialized
  return textParts(result.content).filter((text) => text !== echoed && !serialized.includes(JSON.stringify(text)))
}

function resultValue(result: Tool.NormalizedResult): unknown {
  if (result.output !== undefined) return result.output
  const text = textParts(result.content).join('\n')
  return text === '' ? null : text
}

type CodeModeSnapshot = NonNullable<Tool.Snapshot['codeMode']>

function qualifiedName(tool: Parameters<typeof ToolRuntime.effectiveName>[0]): string {
  const normalized = ToolRuntime.normalizedName(tool)
  const namespace = tool.options?.namespace
  return namespace === undefined ? normalized : `${namespace}.${normalized}`
}

function enclosingNamespaces(namespaces: CodeModeSnapshot['namespaces'], path: string): CodeNamespace[] {
  const segments = path.split('.')
  return segments.flatMap((_, index) => {
    const namespace = namespaces.get(segments.slice(0, index + 1).join('.'))
    return namespace === undefined ? [] : [{name: namespace.name, description: namespace.description}]
  })
}

function currentExecute(
  domain: ToolDomain,
  name: string,
  input: unknown,
  request: ToolRequest,
): Effect.Effect<Tool.NormalizedResult, Tool.Error> {
  const context = toolContext(request, domain)
  const {snapshot} = domain
  return snapshot.codeMode?.execute(name, input, context) ?? snapshot.execute(directCall(name, input, context))
}

function codeModeCapabilities<R>(
  codeMode: CodeModeSnapshot,
  current: CurrentDomain<R>,
  run: EffectRun<R>,
): CodeCapability[] {
  return [...codeMode.tools].map(([name, tool]) => {
    const path = qualifiedName(tool)
    const definition = ToolRuntime.definition(tool)
    return {
      name: CodeMode.capabilityName(path),
      path,
      namespaces: enclosingNamespaces(codeMode.namespaces, path),
      ...(tool.options?.pinned === true ? {pinned: true} : {}),
      description: tool.description,
      errors: [],
      inputSchema: jsonSchemaOnly(definition.inputSchema),
      outputSchema: pluginOutput(definition.outputSchema),
      execute: (input, request) =>
        runTool(
          name,
          run,
          Effect.flatMap(current(request.browserTabId), (domain) => currentExecute(domain, name, input, request)),
        ),
    }
  })
}

function pluginOutput(schema: ReturnType<typeof ToolRuntime.definition>['outputSchema']): SchemaInput {
  return schema === undefined ? PLUGIN_TEXT_OUTPUT : {...schema}
}

function directCapabilities<R>(
  snapshot: Tool.Snapshot,
  current: CurrentDomain<R>,
  run: EffectRun<R>,
): CodeCapability[] {
  return snapshot.definitions.map((definition) => ({
    name: definition.name,
    path: definition.name,
    description: definition.description,
    direct: true,
    errors: [],
    inputSchema: jsonSchemaOnly(definition.inputSchema),
    execute: (input, request) =>
      runTool(
        definition.name,
        run,
        Effect.flatMap(current(request.browserTabId), (domain) =>
          domain.snapshot.execute(directCall(definition.name, input, toolContext(request, domain))),
        ),
      ),
  }))
}

export function toolDomainCapabilities<R>(
  capabilities: readonly CodeCapability[],
  {snapshot}: ToolDomain,
  current: CurrentDomain<R>,
  run: EffectRun<R>,
  collided: (name: string) => void,
): CodeCapability[] {
  const codeMode = snapshot.codeMode
  const offered = codeMode === undefined ? [] : capabilities
  const taken = (capability: CodeCapability) => offered.some((entry) => entry.name === capability.name)
  const added = [
    ...(codeMode === undefined ? [] : codeModeCapabilities(codeMode, current, run)),
    ...directCapabilities(snapshot, current, run),
    ...snapshot.rejected.map(rejectedCapability),
  ]
  added.filter(taken).forEach((capability) => collided(capability.name))
  return [...offered, ...added.filter((capability) => !taken(capability))]
}

function directCall(name: string, input: unknown, context: Tool.Call): Parameters<Tool.Snapshot['execute']>[0] {
  return {
    sessionId: context.sessionId,
    agent: context.agent,
    messageId: context.messageId,
    call: {type: 'tool-call', id: context.id, name, input},
    origin: context.origin,
    client: context.client,
    clientSession: context.clientSession,
    browserTabId: context.browserTabId,
    permission: context.permission,
    ...(context.cancel === undefined ? {} : {cancel: context.cancel}),
  }
}

const CARRIER_CODES: readonly string[] = [aiErrors.TOOL_FAILED.code, aiErrors.APPROVAL_DENIED.code]

function readToolCode(error: Error): string | null {
  if (EvlogError.isEvlogError(error))
    return error.code === undefined || error.code === '' || CARRIER_CODES.includes(error.code) ? null : error.code
  if (!('code' in error) || typeof error.code !== 'string' || error.code === '') return null
  return error.code
}

function declaresCode(capability: CodeCapability, code: string) {
  return capability.unavailable?.code === code || capability.errors.some((entry) => entry.code === code)
}

function withDeclaredCode(
  error: unknown,
  capability: CodeCapability,
  report: ((code: string) => void) | undefined,
): Error {
  if (!(error instanceof Error)) {
    const message = String(error)
    return aiErrors.TOOL_FAILED({message, internal: {thrown: message}})
  }
  const code = readToolCode(error)
  if (code === null) return error
  if (report && EvlogError.isEvlogError(error) && !declaresCode(capability, code)) {
    report(code)
    return error
  }
  const {message} = error
  if (message.startsWith(`${code}: `)) return error
  const bare = message.startsWith(`${code}:`) ? message.slice(code.length + 1).trimStart() : message
  return aiErrors.TOOL_FAILED({message: `${code}: ${bare}`, ...causeFrom(error)})
}

type CatalogNode = {
  tool?: CodeModeCatalog.Tool
  namespace?: CodeNamespace
  readonly children: Map<string, CatalogNode>
}

function getNode(root: CatalogNode, path: string): CatalogNode {
  return path.split('.').reduce((parent, name) => {
    const child: CatalogNode = parent.children.get(name) ?? {children: new Map()}
    parent.children.set(name, child)
    return child
  }, root)
}

function renderCatalog(root: CatalogNode): ReadonlyArray<CodeModeCatalog.Tool | CodeModeCatalog.Namespace> {
  return Array.from(root.children)
    .toSorted(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .flatMap(([name, node]) => {
      const tools = renderCatalog(node)
      const namespace =
        node.namespace === undefined && tools.length === 0
          ? undefined
          : {
              type: 'namespace' as const,
              name,
              ...(node.namespace?.description === undefined ? {} : {description: node.namespace.description}),
              tools,
            }
      if (node.tool === undefined) return namespace === undefined ? [] : [namespace]
      if (namespace === undefined) return [node.tool]
      return [node.tool, namespace]
    })
}

function catalogInventory(
  capabilities: readonly CodeCapability[],
  catalog: readonly CodeModeToolRuntime.ToolDescription[],
): CodeModeCatalog.Inventory {
  const pinned = new Set(capabilities.filter((capability) => capability.pinned === true).map(({path}) => path))
  const root: CatalogNode = {children: new Map()}
  for (const namespace of capabilities.flatMap((capability) => capability.namespaces ?? []))
    getNode(root, namespace.name).namespace = namespace
  for (const tool of catalog)
    getNode(root, tool.path).tool = {
      type: 'tool',
      name: tool.path.split('.').at(-1) ?? tool.path,
      description: tool.description,
      get signature() {
        return tool.signature
      },
      pinned: pinned.has(tool.path),
    }
  return {tools: renderCatalog(root)}
}

function visibleTool(capability: CodeCapability): CodeModeToolRuntime.VisibleTool {
  let schemas: ReturnType<typeof describeSchemas> | undefined
  const described = () => (schemas ??= describeSchemas(capability.inputSchema, capability.outputSchema))
  return {
    description: {
      path: capability.path,
      description: capability.description,
      get signature() {
        const {input, parameters, output} = described()
        const call = parameters.length === 0 ? '()' : `(${input})`
        return `${CodeMode.toolExpression(capability.path)}${call}: Promise<${output}>`
      },
    },
    get parameters() {
      return described().parameters
    },
    namespaces: capability.namespaces ?? [],
  }
}

type SandboxSearch = (input: unknown) => Promise<unknown>

type SearchRunner = Pick<UnitRuntime<never>, 'runUnit' | 'runUnitExit'>

function sandboxIndex(capabilities: readonly CodeCapability[]) {
  const searchIndex = CodeModeToolRuntime.prepare(capabilities.map(visibleTool))
  const inventory = catalogInventory(
    capabilities,
    searchIndex.map((entry) => entry.description),
  )
  return {searchIndex, inventory}
}

function sandboxDiscovery(
  capabilities: readonly CodeCapability[],
  runner: SearchRunner,
): {
  inventory: CodeModeCatalog.Inventory
  search: SandboxSearch
} {
  const {searchIndex, inventory} = sandboxIndex(capabilities)
  const searchTool = CodeModeToolRuntime.makeSearchTool(searchIndex)
  const decode = Schema.decodeUnknownEffect(searchTool.input)
  return {
    inventory,
    search: (input) => runner.runUnit('codemode.search', decode(input).pipe(Effect.flatMap(searchTool.execute))),
  }
}

export type ChatToolSet = {
  unavailable: UnavailableTool[]
  refusing: ChatTool[]
  inventory: CodeModeCatalog.Inventory | undefined
  search: SandboxSearch | null
  codeMode: ChatTool[]
  direct: ChatTool[]
  directed: CodeCapability[]
}

function toolResult(
  capability: CodeCapability,
  exit: Exit.Exit<CapabilityResult, EvlogError>,
  report: ((code: string) => void) | undefined,
) {
  if (Exit.isSuccess(exit)) return exit.value
  if (Cause.hasInterruptsOnly(exit.cause))
    throw withDeclaredCode(aiErrors.TOOL_STOPPED({name: capability.name}), capability, undefined)
  throw withDeclaredCode(Cause.squash(exit.cause), capability, report)
}

function chatTool(capability: CodeCapability, request: ToolRequest, lazy: boolean, runner: SearchRunner): ChatTool {
  return defineTool({
    name: capability.name,
    description: capability.description,
    inputSchema: capability.inputSchema,
    outputSchema: z.unknown(),
    lazy,
  }).server(async (args, context) => {
    const toolCallId = context?.toolCallId
    const signal = context?.abortSignal
    const exit = await runner.runUnitExit(
      'tool.call',
      capability.execute(args, {
        ...request,
        ...(toolCallId === undefined ? {} : {toolCallId}),
        ...(signal === undefined ? {} : {signal}),
      }),
      {signal},
    )
    const {value, files, text} = toolResult(capability, exit, context?.getOptional?.(CodeFailureCapability))
    if (!lazy) return cappedValue(directValue(value, files, text))
    context?.getOptional?.(CodeFilesCapability)?.(files, text)
    return value
  })
}

export function directValue(value: unknown, files: ChatContentPart[], text: string[]): unknown {
  if (files.length === 0 && text.length === 0) return value
  return [...valueParts(value), ...text.map((content): ChatContentPart => ({type: 'text', content})), ...files]
}

function valueParts(value: unknown): ChatContentPart[] {
  if (value === null) return []
  return [{type: 'text', content: typeof value === 'string' ? value : safeStringify(value)}]
}

export type UnavailableTool = {name: string; error: EvlogError}

export type ToolCatalog = {
  inventory: CodeModeCatalog.Inventory | null
  direct: CodeCapability[]
  unavailable: UnavailableTool[]
}

function partitionResults<T, A, E>(items: readonly T[], check: (item: T) => Result.Result<A, E>): [A[], E[]] {
  const results = items.map(check)
  return [
    results.filter(Result.isSuccess).map((result) => result.success),
    results.filter(Result.isFailure).map((result) => result.failure),
  ]
}

function sandboxWrapper(name: string): Result.Result<string, EvlogError> {
  return Result.try({
    try: () => {
      void new Script(`async function ${CODE_MODE_EXTERNAL_PREFIX}${name}(input) {}`)
      return name
    },
    catch: (cause) => aiErrors.TOOL_NOT_BINDABLE({tool: name, reason: failureText(cause)}),
  })
}

function wrapped(capability: CodeCapability): Result.Result<CodeCapability, UnavailableTool> {
  return Result.mapBoth(sandboxWrapper(capability.name), {
    onSuccess: () => capability,
    onFailure: (error) => ({name: capability.name, error}),
  })
}

function bindableTools(tools: readonly UnavailableTool[]): UnavailableTool[] {
  return partitionResults(tools, (tool) => Result.map(sandboxWrapper(tool.name), () => tool))[0]
}

function offeredSplit(
  capabilities: readonly CodeCapability[],
  codeMode: boolean,
): {sandboxed: CodeCapability[]; direct: CodeCapability[]; unavailable: UnavailableTool[]} {
  const [readable, unreadable] = readableCapabilities(capabilities)
  const [candidates, direct] = partition(readable, (capability) => codeMode && capability.direct !== true)
  const [sandboxed, unbound] = partitionResults(candidates, wrapped)
  return {sandboxed, direct, unavailable: [...unreadable, ...unbound]}
}

function rejectedCapability({name, error}: UnavailableTool): CodeCapability {
  return {
    name,
    path: name,
    description: error.message,
    errors: [],
    inputSchema: {type: 'object', properties: {}},
    execute: () => Effect.fail(error),
    unavailable: error,
  }
}

function readableSchemas(capability: CodeCapability): Result.Result<CodeCapability, UnavailableTool> {
  if (capability.unavailable !== undefined) return Result.fail({name: capability.name, error: capability.unavailable})
  return Result.try({
    try: () => {
      describeSchemas(capability.inputSchema, capability.outputSchema)
      return capability
    },
    catch: (cause) => ({
      name: capability.name,
      error: aiErrors.TOOL_SCHEMA_UNREADABLE({tool: capability.name, reason: failureText(cause)}),
    }),
  })
}

function readableCapabilities(capabilities: readonly CodeCapability[]): [CodeCapability[], UnavailableTool[]] {
  return partitionResults(capabilities, readableSchemas)
}

export function toolCatalog(capabilities: readonly CodeCapability[], codeMode: boolean): ToolCatalog {
  const {sandboxed, direct, unavailable} = offeredSplit(capabilities, codeMode)
  return {inventory: sandboxed.length === 0 ? null : sandboxIndex(sandboxed).inventory, direct, unavailable}
}

export function chatToolSet(
  capabilities: readonly CodeCapability[],
  request: ToolRequest,
  codeMode: boolean,
  runner: SearchRunner,
): ChatToolSet {
  const {sandboxed, direct: directed, unavailable} = offeredSplit(capabilities, codeMode)
  return {
    unavailable,
    refusing: codeMode
      ? bindableTools(unavailable).map((tool) => chatTool(rejectedCapability(tool), request, true, runner))
      : [],
    ...(codeMode ? sandboxDiscovery(sandboxed, runner) : {inventory: undefined, search: null}),
    codeMode: sandboxed.map((capability) => chatTool(capability, request, true, runner)),
    direct: directed.map((capability) => chatTool(capability, request, false, runner)),
    directed,
  }
}
