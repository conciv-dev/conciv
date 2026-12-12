import {splitProps, type JSX} from 'solid-js'
import {Button} from '@conciv/ui-kit-system'

const ACTION_BUTTON = 'flex-none gap-1.5 rounded-sm pad-optical-1.25 font-semibold text-xs leading-none'
const DENY = 'hover:color-error'

export function ActionRow(props: {children: JSX.Element; class?: string}): JSX.Element {
  const [local] = splitProps(props, ['children', 'class'])
  return <div class={`flex flex-wrap gap-2 items-center ${local.class ?? ''}`}>{local.children}</div>
}

export function ActionButton(
  props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & {intent?: 'allow' | 'deny' | 'neutral'},
): JSX.Element {
  const [local, rest] = splitProps(props, ['intent', 'class'])
  return (
    <Button
      variant={local.intent === 'allow' ? 'solid' : 'outline'}
      size="none"
      class={`${ACTION_BUTTON}  ${local.intent === 'deny' ? DENY : ''}  ${local.class ?? ''}`}
      {...rest}
    />
  )
}
