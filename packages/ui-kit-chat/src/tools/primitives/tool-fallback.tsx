import {createContext, createMemo, useContext, type Accessor, type JSX} from 'solid-js'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import type {ToolViewCtx} from '@conciv/types/tool-view-types'
import {toolStatus, type ToolStatus} from './tool-status.js'
import {chatKitErrors} from '@conciv/errors'

function argsText(part: ToolCallPart): string {
  const raw = part.arguments?.trim() ?? ''
  try {
    return JSON.stringify(JSON.parse(raw || '{}'), null, 2)
  } catch {
    return raw
  }
}

function resultText(result: ToolResultPart | undefined): string {
  if (!result || result.outcome === 'cancelled') return ''
  if (typeof result.content === 'string') return result.content
  return JSON.stringify(result.content, null, 2)
}

export function fallbackErrorText(result: ToolResultPart | undefined): string | undefined {
  if (result?.state !== 'error' || result.outcome === 'cancelled') return undefined
  if (result.error) return typeof result.error === 'string' ? result.error : JSON.stringify(result.error)
  return resultText(result) || undefined
}

type ToolFallbackContextValue = {
  part: Accessor<ToolCallPart>
  result: Accessor<ToolResultPart | undefined>
  ctx: Accessor<ToolViewCtx>
  durationMs: Accessor<number | undefined>
  name: Accessor<string>
  status: Accessor<ToolStatus>
  argsText: Accessor<string>
  resultText: Accessor<string>

  resultName: Accessor<string>
  error: Accessor<string | undefined>
}

const ToolFallbackContext = createContext<ToolFallbackContextValue>()

export function useToolFallback(): ToolFallbackContextValue {
  const context = useContext(ToolFallbackContext)
  if (!context)
    throw chatKitErrors.OUTSIDE_PROVIDER({part: 'ToolFallback sub-components', provider: 'ToolFallback.Root'})
  return context
}

function Root(props: {
  part: ToolCallPart
  result: ToolResultPart | undefined
  ctx: ToolViewCtx
  durationMs?: number
  children: JSX.Element
}): JSX.Element {
  const status = createMemo(() => toolStatus(props.part, props.result))
  const toolArgsText = createMemo(() => argsText(props.part))
  const toolResultText = createMemo(() => resultText(props.result))
  const toolErrorText = createMemo(() => fallbackErrorText(props.result))
  return (
    <ToolFallbackContext.Provider
      value={{
        part: () => props.part,
        result: () => props.result,
        ctx: () => props.ctx,
        durationMs: () => props.durationMs,
        name: () => props.part.name,
        status,
        argsText: toolArgsText,
        resultText: toolResultText,
        resultName: () => (typeof props.result?.content === 'string' ? 'result.txt' : 'result.json'),
        error: toolErrorText,
      }}
    >
      {props.children}
    </ToolFallbackContext.Provider>
  )
}

export const ToolFallback = Object.assign(Root, {Root})
