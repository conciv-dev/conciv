import {splitProps, type ComponentProps, type JSX} from 'solid-js'
import {HoverCard as Kit} from '@conciv/ui-kit-system'

export type HoverCardProps = Omit<ComponentProps<typeof Kit.Root>, 'children'> & {
  trigger: JSX.Element
  triggerClass?: string
  label?: string
  class?: string
  children: JSX.Element
}

export function HoverCard(props: HoverCardProps): JSX.Element {
  const [local, machine] = splitProps(props, ['trigger', 'triggerClass', 'label', 'class', 'children'])
  return (
    <Kit.Root {...machine}>
      <Kit.Trigger class={local.triggerClass} aria-label={local.label}>
        {local.trigger}
      </Kit.Trigger>
      <Kit.Content role={local.label === undefined ? undefined : 'group'} aria-label={local.label}>
        <div class={local.class}>{local.children}</div>
      </Kit.Content>
    </Kit.Root>
  )
}
