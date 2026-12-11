import {createUniqueId, type JSX} from 'solid-js'
import ChevronLeft from 'lucide-solid/icons/chevron-left'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {BranchPicker as BranchPickerPrimitive, useBranch} from '../primitives/branch-picker/branch-picker.js'
import {TooltipIconButtonSlot} from '@conciv/ui-kit-system'

export function BranchPicker(props: {class?: string}): JSX.Element {
  const branch = useBranch()
  const previousId = createUniqueId()
  const nextId = createUniqueId()
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      class={`text-xs color-faint leading-normal inline-flex gap-0.5 items-center ${props.class ?? ''}`}
    >
      <TooltipIconButtonSlot
        id={previousId}
        tooltip="Previous"
        size="none"
        class="focus-ring rounded-lg size-6 justify-center"
        disabled={branch.index <= 0}
      >
        {(triggerProps) => (
          <BranchPickerPrimitive.Previous
            id={previousId}
            render={(actionProps) => (
              <button {...triggerProps(actionProps)}>
                <ChevronLeft size={14} />
              </button>
            )}
          />
        )}
      </TooltipIconButtonSlot>
      <span class="font-medium tabular-nums">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <TooltipIconButtonSlot
        id={nextId}
        tooltip="Next"
        size="none"
        class="focus-ring rounded-lg size-6 justify-center"
        disabled={branch.index >= branch.count - 1}
      >
        {(triggerProps) => (
          <BranchPickerPrimitive.Next
            id={nextId}
            render={(actionProps) => (
              <button {...triggerProps(actionProps)}>
                <ChevronRight size={14} />
              </button>
            )}
          />
        )}
      </TooltipIconButtonSlot>
    </BranchPickerPrimitive.Root>
  )
}
