import {createUniqueId, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import ChevronLeft from 'lucide-solid/icons/chevron-left'
import ChevronRight from 'lucide-solid/icons/chevron-right'
import {buttonClass, Tooltip} from '@conciv/ui-kit-system'
import {BranchPicker as BranchPickerPrimitive, useBranch} from '../primitives/branch-picker/branch-picker.js'

const STEP = buttonClass({variant: 'ghost', size: 'icon-custom', class: 'size-6'})

const STEPS = {
  previous: {label: 'Previous', Part: BranchPickerPrimitive.Previous, Icon: ChevronLeft},
  next: {label: 'Next', Part: BranchPickerPrimitive.Next, Icon: ChevronRight},
}

export function BranchPicker(props: {class?: string}): JSX.Element {
  const branch = useBranch()
  return (
    <BranchPickerPrimitive.Root
      hideWhenSingleBranch
      class={`text-chat-xs color-faint leading-normal inline-flex gap-0.5 items-center ${props.class ?? ''}`}
    >
      <BranchStep step={STEPS.previous} disabled={branch.index <= 0} />
      <span class="font-medium tabular-nums">
        <BranchPickerPrimitive.Number /> / <BranchPickerPrimitive.Count />
      </span>
      <BranchStep step={STEPS.next} disabled={branch.index >= branch.count - 1} />
    </BranchPickerPrimitive.Root>
  )
}

function BranchStep(props: {step: (typeof STEPS)['previous']; disabled: boolean}): JSX.Element {
  const id = createUniqueId()
  return (
    <Tooltip.Root ids={{trigger: id}} disabled={props.disabled}>
      <Tooltip.Trigger
        class={STEP}
        aria-label={props.step.label}
        asChild={(triggerProps) => (
          <Dynamic
            component={props.step.Part}
            id={id}
            render={(actionProps) => (
              <button {...triggerProps(actionProps)}>
                <Dynamic component={props.step.Icon} size={14} />
              </button>
            )}
          />
        )}
      />
      <Tooltip.Content>{props.step.label}</Tooltip.Content>
    </Tooltip.Root>
  )
}
