import {chatKitErrors} from '@conciv/errors'
import {toolStatus, type ToolStatus} from '@conciv/ui-kit-chat/tools'
import {type FileDiffOptions, SolidPatchDiff} from '@conciv/solid-diffs'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {type Accessor, createContext, createMemo, For, type JSX, useContext} from 'solid-js'
import {
  type ApplyPatchBlock,
  type ApplyPatchInfo,
  claudeBlockToUnifiedDiff,
  parseClaudePatchBlocks,
  patchInfo,
  readPatchText,
} from './apply-patch-text.js'

type ApplyPatchContextValue = {
  name: Accessor<string>
  blocks: Accessor<ApplyPatchBlock[]>
  info: Accessor<ApplyPatchInfo>
  status: Accessor<ToolStatus>
  fileLabel: Accessor<string>
}

const ApplyPatchContext = createContext<ApplyPatchContextValue>()

export function useApplyPatch(): ApplyPatchContextValue {
  const context = useContext(ApplyPatchContext)
  if (!context) throw chatKitErrors.OUTSIDE_ROOT({tool: 'ApplyPatch'})
  return context
}

function Root(props: {part: ToolCallPart; result: ToolResultPart | undefined; children: JSX.Element}): JSX.Element {
  const patchText = createMemo(() => readPatchText(props.part))
  const info = createMemo(() => patchInfo(patchText()))
  const blocks = createMemo(() => parseClaudePatchBlocks(patchText()))
  const status = createMemo(() => toolStatus(props.part, props.result))
  const fileLabel = () => {
    const files = info().files
    return files.length === 1 ? (files[0] ?? '') : files.length > 1 ? `${files.length} files` : ''
  }
  return (
    <ApplyPatchContext.Provider value={{name: () => props.part.name, blocks, info, status, fileLabel}}>
      {props.children}
    </ApplyPatchContext.Provider>
  )
}

function Diffs(props: {options?: FileDiffOptions<undefined, undefined>; class?: string}): JSX.Element {
  const context = useApplyPatch()
  return (
    <For each={context.blocks()}>
      {(block) => (
        <SolidPatchDiff class={props.class} options={props.options} patch={claudeBlockToUnifiedDiff(block)} />
      )}
    </For>
  )
}

export const ApplyPatch = Object.assign(Root, {Root, Diffs})
