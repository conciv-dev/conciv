import {createMemo, type JSX} from 'solid-js'
import X from 'lucide-solid/icons/x'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {REMOVE} from './classes.js'

export function CornerRemoveButton(props: {label: string; onRemove: () => void}): JSX.Element {
  const service = useMachine({machine: button, props: {type: 'button', action: () => props.onRemove()}})
  const api = createMemo(() => button.connect(service, service.normalize))
  return (
    <button {...api().getRootProps()} class={REMOVE} data-corner="top-end" aria-label={props.label}>
      <svg viewBox="0 0 16 16" class="color-faint size-full inset-0 absolute overflow-visible" aria-hidden="true">
        <circle cx="8" cy="8" r="9" class="color-inverted fill-current" />
        <circle cx="8" cy="8" r="8" fill="currentColor" />
      </svg>
      <X viewBox="-4 -4 32 32" class="inset-0 absolute" aria-hidden="true" />
    </button>
  )
}
