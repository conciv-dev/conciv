import {createUniqueId, type JSX} from 'solid-js'
import ChevronLeft from 'lucide-solid/icons/chevron-left'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {buttonClass, Tooltip} from '@conciv/ui-kit-system'
import {BranchPicker as BranchPickerPrimitive, useBranch} from '../primitives/branch-picker/branch-picker.js'

const STEP = buttonClass({variant: 'ghost', size: 'icon-xs'})

export function BranchPicker(props: {class?: string}): JSX.Element {
  const branch = useBranch()
  const previousId = createUniqueId()
  const nextId = createUniqueId()
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      class={`text-chat-xs color-faint leading-normal inline-flex gap-0.5 items-center ${props.class ?? ''}`}
    >
      <Tooltip.Root ids={{trigger: previousId}} disabled={branch.index <= 0}>
        <Tooltip.Trigger
          class={STEP}
          aria-label="Previous"
          asChild={(triggerProps) => (
            <BranchPickerPrimitive.Previous
              id={previousId}
              render={(actionProps) => (
                <button {...triggerProps(actionProps)}>
                  <ChevronLeft class="size-3.5" />
                </button>
              )}
            />
          )}
        />
        <Tooltip.Content>Previous</Tooltip.Content>
      </Tooltip.Root>
      <span class="font-medium tabular-nums">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <Tooltip.Root ids={{trigger: nextId}} disabled={branch.index >= branch.count - 1}>
        <Tooltip.Trigger
          class={STEP}
          aria-label="Next"
          asChild={(triggerProps) => (
            <BranchPickerPrimitive.Next
              id={nextId}
              render={(actionProps) => (
                <button {...triggerProps(actionProps)}>
                  <ChevronRight class="size-3.5" />
                </button>
              )}
            />
          )}
        />
        <Tooltip.Content>Next</Tooltip.Content>
      </Tooltip.Root>
    </BranchPickerPrimitive.Root>
  )
}
