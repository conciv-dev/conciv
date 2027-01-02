import {z} from 'zod'
import {Log} from '@internal/log/effect'
import type {EngineRuntime} from '../engine/lib/logging.js'
import {tokenUsageToSnapshot} from '@conciv/types/usage-types'
import {type ChatMiddlewareContext, defineChatMiddleware} from '@tanstack/ai'

type ToolRun = {name: string; durationMs: number; success: boolean; error?: string}

type StepUsage = {model: string; inputTokens: number; outputTokens: number}

const MessageSchema = z.object({message: z.string()})

function errorText(thrown: unknown): string {
  if (thrown instanceof Error) return thrown.message
  return MessageSchema.safeParse(thrown).data?.message ?? String(thrown)
}

function added(current: number | undefined, next: number | undefined): number | undefined {
  return next === undefined ? current : (current ?? 0) + next
}

function reported(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
}

export function aiEvent(runtime: EngineRuntime) {
  const models = new Set<string>()
  const tools: ToolRun[] = []
  const stepsUsage: StepUsage[] = []
  const counted = {calls: 0, steps: 0, retries: 0}
  const summed: {
    inputTokens?: number
    outputTokens?: number
    totalTokens?: number
    cacheReadTokens?: number
    cacheWriteTokens?: number
    reasoningTokens?: number
    costUsd?: number
  } = {}
  const terminal: {
    provider?: string
    contextWindow?: number
    finishReason?: string
    totalDurationMs?: number
    abortReason?: string
    cancelRequested?: boolean
    error?: string
  } = {}
  let written = false
  const noteCall = (ctx: ChatMiddlewareContext) => {
    models.add(ctx.model)
    terminal.provider = ctx.provider
  }
  const write = () => {
    written = true
    const seen = [...models]
    const ai = reported({
      ...summed,
      ...terminal,
      calls: counted.calls,
      steps: counted.steps > 0 ? counted.steps : undefined,
      retries: counted.retries > 0 ? counted.retries : undefined,
      model: seen.at(-1),
      models: seen.length > 1 ? seen : undefined,
      stepsUsage: stepsUsage.length > 0 ? stepsUsage : undefined,
      tools: tools.length > 0 ? tools : undefined,
      toolCalls: tools.length > 0 ? tools.map((tool) => tool.name) : undefined,
    })
    return runtime.runInCurrentUnit(Log.info('[ai] a chat turn ran', {ai}))
  }
  return defineChatMiddleware({
    name: 'conciv-ai-event',
    onConfig: (ctx) => {
      if (ctx.phase === 'beforeModel') counted.calls += 1
      noteCall(ctx)
    },
    onIteration: (ctx) => {
      counted.steps += 1
      noteCall(ctx)
    },
    onUsage: (ctx, usage) => {
      const snapshot = tokenUsageToSnapshot(usage)
      summed.inputTokens = added(summed.inputTokens, snapshot.inputTokens)
      summed.outputTokens = added(summed.outputTokens, snapshot.outputTokens)
      summed.totalTokens = added(summed.totalTokens, usage.totalTokens)
      summed.cacheReadTokens = added(summed.cacheReadTokens, snapshot.cacheReadTokens)
      summed.cacheWriteTokens = added(summed.cacheWriteTokens, snapshot.cacheWriteTokens)
      summed.reasoningTokens = added(summed.reasoningTokens, snapshot.reasoningTokens)
      summed.costUsd = added(summed.costUsd, snapshot.totalCostUsd)
      terminal.contextWindow = snapshot.contextWindow ?? terminal.contextWindow
      stepsUsage.push({model: ctx.model, inputTokens: usage.promptTokens, outputTokens: usage.completionTokens})
      noteCall(ctx)
    },
    onAfterToolCall: (_ctx, info) => {
      tools.push({
        name: info.toolName,
        durationMs: info.duration,
        success: info.ok,
        ...(info.ok ? {} : {error: errorText(info.error)}),
      })
      return undefined
    },
    onModelError: () => {
      counted.retries += 1
    },
    onFinish: (ctx, info) => {
      if (written) return
      noteCall(ctx)
      terminal.totalDurationMs = info.duration
      if (info.finishReason !== null) terminal.finishReason = info.finishReason
      return write()
    },
    onAbort: (_ctx, info) => {
      if (written) return
      terminal.totalDurationMs = info.duration
      if (info.reason !== undefined) terminal.abortReason = info.reason
      if (info.cancelRequested !== undefined) terminal.cancelRequested = info.cancelRequested
      return write()
    },
    onError: (_ctx, info) => {
      if (written) return
      terminal.totalDurationMs = info.duration
      terminal.error = errorText(info.error)
      return write()
    },
  })
}
