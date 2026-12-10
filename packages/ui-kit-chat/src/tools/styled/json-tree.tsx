import type {JSX} from 'solid-js'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {VirtualJsonTree} from '@conciv/ui-kit-system'
import {SUNKEN_SURFACE} from './code-block.js'

const JSON_TREE_ROOT = `json-tree font-chat-mono text-chat-xs leading-normal max-h-55 w-full ${SUNKEN_SURFACE} overflow-auto p-1.5`

export function JsonTree(props: {data: unknown}): JSX.Element {
  return (
    <div data-code-surface="" class="min-w-0">
      <VirtualJsonTree
        data={props.data}
        defaultExpandedDepth={1}
        collapseStringsAfterLength={60}
        maxPreviewItems={5}
        groupArraysAfterLength={20}
        class={JSON_TREE_ROOT}
        arrow={<ChevronRight size={12} aria-hidden="true" />}
      />
    </div>
  )
}
