import type {JSX} from 'solid-js'
import {SUNKEN_SURFACE} from './code-block.js'
import {VirtualJsonTree} from '@conciv/ui-kit-system'
import ChevronRight from 'lucide-solid/icons/chevron-right'

const JSON_TREE_ROOT = `font-mono text-xs leading-normal max-h-56 w-full ${SUNKEN_SURFACE} overflow-auto p-1.5`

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
        arrow={<ChevronRight aria-hidden="true" />}
      />
    </div>
  )
}
