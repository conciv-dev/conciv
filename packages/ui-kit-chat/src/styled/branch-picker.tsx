import {type JSX} from 'solid-js'
import ChevronLeft from 'lucide-solid/icons/chevron-left'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {BranchPicker as BranchPickerPrimitive} from '../primitives/branch-picker/branch-picker.js'
import {TooltipIconButton} from '@conciv/ui-kit-system'

export function BranchPicker(props: {class?: string}): JSX.Element {
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      class={`text-chat-xs text-chat-text-3 leading-normal inline-flex gap-0.5 items-center ${props.class ?? ''}`}
    >
      <BranchPickerPrimitive.Previous
        render={(buttonProps) => (
          <TooltipIconButton {...buttonProps} tooltip="Previous" class="size-6">
            <ChevronLeft size={14} />
          </TooltipIconButton>
        )}
      />
      <span class="font-medium tabular-nums">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <BranchPickerPrimitive.Next
        render={(buttonProps) => (
          <TooltipIconButton {...buttonProps} tooltip="Next" class="size-6">
            <ChevronRight size={14} />
          </TooltipIconButton>
        )}
      />
    </BranchPickerPrimitive.Root>
  )
}
