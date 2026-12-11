import type {JSX} from 'solid-js'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {VirtualJsonTree} from '@conciv/ui-kit-system'
import {SUNKEN_SURFACE} from './code-block.js'

const JSON_TREE_PARTS =
  'flex flex-col [&_[data-part=branch]]:h-full [&_:is([data-part=branch-control],[data-part=item])]:flex [&_:is([data-part=branch-control],[data-part=item])]:items-center [&_:is([data-part=branch-control],[data-part=item])]:gap-[0.25rem] [&_:is([data-part=branch-control],[data-part=item])]:box-border [&_:is([data-part=branch-control],[data-part=item])]:h-full [&_:is([data-part=branch-control],[data-part=item])]:leading-[1rem] [&_:is([data-part=branch-control],[data-part=item])]:py-[0.125rem] [&_:is([data-part=branch-control],[data-part=item])]:pe-[0.25rem] [&_:is([data-part=branch-control],[data-part=item])]:ps-[calc((var(--depth)-1)*0.75rem)] [&_[data-part=branch-control]]:cursor-pointer [&_:is([data-part=branch-control],[data-part=item]):hover]:bg-hover [&_:is([data-part=branch-control],[data-part=item]):focus-visible]:[outline:0.125rem_solid_var(--chat-accent)] [&_:is([data-part=branch-control],[data-part=item]):focus-visible]:[outline-offset:-2px] [&_:is([data-part=branch-text],[data-part=item-text])]:flex-1 [&_:is([data-part=branch-text],[data-part=item-text])]:min-w-0 [&_:is([data-part=branch-text],[data-part=item-text])]:overflow-hidden [&_:is([data-part=branch-text],[data-part=item-text])]:text-ellipsis [&_:is([data-part=branch-text],[data-part=item-text])]:whitespace-nowrap [&_:is([data-part=branch-text],[data-part=item-text])]:[text-box:trim-both_cap_alphabetic] [&_:is([data-part=branch-text],[data-part=item-text])]:min-h-[1lh] [@supports(text-box:cap_alphabetic)]:[&_:is([data-part=branch-text],[data-part=item-text])]:py-[calc((1lh-1cap)/2)] [&_[data-part=branch-indicator]]:inline-flex [&_[data-part=branch-indicator]]:items-center [&_[data-part=branch-indicator]]:justify-center [&_[data-part=branch-indicator]]:shrink-0 [&_[data-part=branch-indicator]]:[transition:rotate_150ms_var(--chat-ease)] [&_[data-part=branch-indicator][data-state=open]]:rotate-90 [&_:is([data-kind=key],[data-kind=colon],[data-kind=preview-text])]:color-faint [&_[data-type=string]]:color-primary [&_:is([data-type=number],[data-type=boolean])]:color-success svg:size-[0.75rem] svg:shrink-0'

const JSON_TREE_ROOT = `${JSON_TREE_PARTS} font-mono text-xs leading-normal max-h-55 w-full ${SUNKEN_SURFACE} overflow-auto p-1.5`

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
