import {type JSX} from 'solid-js'
import ChevronLeft from 'lucide-solid/icons/chevron-left'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {BranchPicker as BranchPickerPrimitive, useBranch} from '../primitives/branch-picker/branch-picker.js'
import {TooltipIconButtonSlot} from '@conciv/ui-kit-system'

export function BranchPicker(props: {class?: string}): JSX.Element {
  const branch = useBranch()
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      class={`text-chat-xs text-chat-text-3 leading-normal inline-flex gap-0.5 items-center ${props.class ?? ''}`}
    >
      <TooltipIconButtonSlot tooltip="Previous" class="size-6" disabled={branch.index <= 0}>
        {(buttonProps) => (
          <BranchPickerPrimitive.Previous
            render={(actionProps) => (
              <button {...actionProps} {...buttonProps()}>
                <ChevronLeft size={14} />
              </button>
            )}
          />
        )}
      </TooltipIconButtonSlot>
      <span class="font-medium tabular-nums">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <TooltipIconButtonSlot tooltip="Next" class="size-6" disabled={branch.index >= branch.count - 1}>
        {(buttonProps) => (
          <BranchPickerPrimitive.Next
            render={(actionProps) => (
              <button {...actionProps} {...buttonProps()}>
                <ChevronRight size={14} />
              </button>
            )}
          />
        )}
      </TooltipIconButtonSlot>
    </BranchPickerPrimitive.Root>
  )
}
