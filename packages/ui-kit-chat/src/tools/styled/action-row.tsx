import {splitProps, type JSX} from 'solid-js'
import {cva} from 'class-variance-authority'
import {Button} from '@conciv/ui-kit-system'
import {FOCUS} from '../../styled/classes.js'

const actionButton = cva(
  `flex-none inline-flex items-center rounded-chat-sm pad-optical-1.25 font-semibold text-chat-sm leading-none ${FOCUS}`,
  {
    variants: {
      intent: {
        neutral: 'bg-chat-fill border-chat-line text-chat-text-2 hover:bg-chat-fill-strong',
        deny: 'bg-chat-fill border-chat-line text-chat-text-2 hover:bg-chat-fill-strong hover:text-chat-danger',
        allow: '',
      },
    },
    defaultVariants: {intent: 'neutral'},
  },
)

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
      variant={local.intent === 'allow' ? 'solid' : 'plain'}
      size="none"
      class={`${actionButton({intent: local.intent ?? 'neutral'})}  ${local.class ?? ''}`}
      {...rest}
    />
  )
}
