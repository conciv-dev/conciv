import {z} from 'zod'
import {randomBytes} from 'node:crypto'
import {serveHono} from '@conciv/serve'
import {Log} from '@internal/log/effect'
import type {AnyTool} from '@tanstack/ai'
import {Effect, Exit, Scope} from 'effect'
import type {EngineRuntime} from '../engine/lib/logging.js'
import {inSpan, type SpanAttributes, type Tracer} from './spans.js'
import {imageBlocks, imagesIn, withoutImages} from '@conciv/types/chat-message-types'
import {aiErrors, catalogError, causeFrom, engineRuntimeErrors} from '@conciv/errors'
import type {HarnessPermissionAsk, HarnessPermissionVerdict} from '@conciv/types/harness-types'
import {
  type BridgePermission,
  createToolBridgeCore,
  handleBridgeJsonRpc,
  hostForSandbox,
  type PermissionToolResult,
  type ProvisionedBridge,
  timingSafeBearerEqual,
  type ToolBridgeCore,
  type ToolBridgeCoreOptions,
  type ToolBridgeProvisioner,
} from '@tanstack/ai-sandbox'

export type AskPermission = (threadId: string, ask: HarnessPermissionAsk) => Effect.Effect<HarnessPermissionVerdict>

const PromptRequestSchema = z.object({
  tool_name: z.string().catch('tool'),
  input: z.record(z.string(), z.unknown()).catch({}),
  tool_use_id: z.string().min(1).optional().catch(undefined),
})

const TARGET_FIELDS = ['command', 'file_path', 'notebook_path', 'path', 'url'] as const

function readPromptAsk(request: unknown): HarnessPermissionAsk {
  const {tool_name, input, tool_use_id} = PromptRequestSchema.parse(request ?? {})
  const target = TARGET_FIELDS.map((field) => input[field]).find((value) => typeof value === 'string')
  return {
    action: tool_name.toLowerCase(),
    resources: [typeof target === 'string' ? target : '*'],
    metadata: input,
    ...(tool_use_id === undefined ? {} : {toolCallId: tool_use_id}),
  }
}

type PermissionCallback = (
  threadId: string,
  ask: HarnessPermissionAsk,
  signal: AbortSignal,
) => Promise<HarnessPermissionVerdict>

function permissionReply(asked: HarnessPermissionAsk, verdict: HarnessPermissionVerdict): PermissionToolResult {
  if (verdict.allowed) return {behavior: 'allow', updatedInput: asked.metadata}
  return {behavior: 'deny', message: verdict.message}
}
const ToolReplySchema = z.looseObject({
  result: z.looseObject({content: z.tuple([z.object({type: z.literal('text'), text: z.string()})])}),
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parsed(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

function withImageBlocks(reply: unknown): unknown {
  const tool = ToolReplySchema.safeParse(reply)
  if (!tool.success) return reply
  const value = parsed(tool.data.result.content[0].text)
  const images = imagesIn(value)
  if (images.length === 0) return reply
  const content = [{type: 'text', text: JSON.stringify(withoutImages(value))}, ...imageBlocks(images)]
  return {...tool.data, result: {...tool.data.result, content}}
}

const ToolServerMessageSchema = z
  .object({
    method: z.string().catch('unknown'),
    params: z.object({name: z.string()}).optional().catch(undefined),
  })
  .catch({method: 'unknown'})

const CLAUDE_TOOL_USE_ID = 'claudecode/toolUseId'

const ToolCallMetaSchema = z
  .object({params: z.object({_meta: z.looseObject({[CLAUDE_TOOL_USE_ID]: z.string().min(1)})})})
  .transform((message) => message.params._meta[CLAUDE_TOOL_USE_ID])

export const HarnessCallSchema = z.looseObject({harnessToolCallId: z.string().min(1)})

function callContext(context: unknown, message: unknown): unknown {
  const id = ToolCallMetaSchema.safeParse(message)
  if (!id.success) return context
  return {...(isRecord(context) ? context : {}), harnessToolCallId: id.data}
}

function toolServerAttributes(message: unknown): SpanAttributes {
  const {method, params} = ToolServerMessageSchema.parse(message)
  return params === undefined ? {'rpc.method': method} : {'rpc.method': method, 'conciv.tool.name': params.name}
}

const answer = Effect.fn('ToolServer.answer')(function* (
  coreFor: (message: unknown) => ToolBridgeCore,
  request: Request,
) {
  if (request.method !== 'POST') return new Response(null, {status: 405})
  const failed = (cause: unknown) =>
    catalogError(cause) ?? engineRuntimeErrors.TOOL_SERVER_REQUEST_FAILED(causeFrom(cause))
  const message = parsed(yield* Effect.tryPromise({try: () => request.text(), catch: failed}))
  if (message === undefined) return new Response('invalid JSON body', {status: 400})
  const core = coreFor(message)
  const reply = yield* Effect.tryPromise({try: () => handleBridgeJsonRpc(core, message), catch: failed}).pipe(
    Effect.withSpan('ToolServer.request', {attributes: toolServerAttributes(message)}),
  )
  if (reply === null) return new Response(null, {status: 202})
  return Response.json(withImageBlocks(reply))
})

function promptPermission(
  permission: BridgePermission | undefined,
  ask: PermissionCallback,
  threadId: string,
  signal: AbortSignal,
  tracer: Tracer | undefined,
): BridgePermission | undefined {
  if (permission === undefined) return undefined
  return {
    toolName: permission.toolName,
    resolve: (request) =>
      inSpan(tracer, 'ToolServer.permission', {'conciv.session.id': threadId}, () => {
        const asked = readPromptAsk(request)
        return ask(threadId, asked, signal).then((verdict) => permissionReply(asked, verdict))
      }),
  }
}

export function askingToolProvisioner(
  ask: PermissionCallback,
  tracer: Tracer | undefined,
  runtime: EngineRuntime,
  parent?: Scope.Scope,
): ToolBridgeProvisioner {
  return {
    provision: (tools, {provider, ...options}) =>
      inSpan(
        tracer,
        'ToolServer.provision',
        {'conciv.session.id': options.threadId, 'conciv.tool.count': tools.length},
        () =>
          runtime.runUnit(
            'tool-bridge.open',
            provisionToolServer(tools, provider, options, ask, runtime, parent, tracer),
            {
              signal: options.signal,
            },
          ),
      ),
  }
}

const provisionToolServer = Effect.fn('ToolServer.listen')(function* (
  tools: Array<AnyTool>,
  provider: string,
  options: ToolBridgeCoreOptions,
  ask: PermissionCallback,
  runtime: EngineRuntime,
  parent: Scope.Scope | undefined,
  tracer: Tracer | undefined,
) {
  const token = randomBytes(24).toString('hex')
  const scope = parent ? yield* Scope.fork(parent, 'sequential') : yield* Scope.make()
  const close = Scope.close(scope, Exit.void)
  return yield* Effect.gen(function* () {
    const {port} = yield* serveHono({
      port: 0,
      gracefulCloseMs: 0,
      fetch: (request) => {
        if (!timingSafeBearerEqual(request.headers.get('authorization') ?? undefined, token))
          return new Response('unauthorized', {status: 401})
        const signal = options.signal ? AbortSignal.any([request.signal, options.signal]) : request.signal
        const coreFor = (message: unknown) =>
          createToolBridgeCore(tools, {
            ...options,
            context: callContext(options.context, message),
            permission: promptPermission(options.permission, ask, options.threadId, signal, tracer),
          })
        return runtime.runUnit(
          'tool-bridge.request',
          answer(coreFor, request).pipe(
            Effect.catchCause((cause) =>
              Log.error('The tool bridge request failed.', {cause}).pipe(Effect.as(new Response(null, {status: 500}))),
            ),
          ),
          {signal},
        )
      },
    }).pipe(Scope.provide(scope))
    if (!port) return yield* Effect.fail(aiErrors.TOOL_SERVER_NO_PORT())
    return {
      name: 'tanstack',
      url: `http://${hostForSandbox(provider)}:${port}/mcp`,
      token,
      close: () => runtime.runUnit('tool-bridge.close', close),
    } satisfies ProvisionedBridge
  }).pipe(Effect.onError(() => close))
})
