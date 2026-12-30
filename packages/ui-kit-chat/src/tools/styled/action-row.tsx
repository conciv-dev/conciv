import {cva} from 'class-variance-authority'
import {type JSX, splitProps} from 'solid-js'
import {FOCUS} from '../../styled/classes.js'
import {Button, cn} from '@conciv/ui-kit-system'

const actionButton = cva(
  `flex-none inline-flex items-center rounded-sm pad-optical-1.25 font-semibold text-sm leading-none ${FOCUS}`,
  {
    variants: {
      intent: {
        neutral: 'color-muted',
        deny: 'color-muted hover:color-error',
        allow: '',
      },
    },
    defaultVariants: {intent: 'neutral'},
  },
)

export function ActionRow(props: {children: JSX.Element; class?: string}): JSX.Element {
  const [local] = splitProps(props, ['children', 'class'])
  return <div class={cn('flex flex-wrap gap-2 items-center', local.class)}>{local.children}</div>
}

export function ActionButton(
  props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & {intent?: 'allow' | 'deny' | 'neutral'},
): JSX.Element {
  const [local, rest] = splitProps(props, ['intent', 'class'])
  return (
    <Button
      variant={local.intent === 'allow' ? 'solid' : 'outline'}
      size="none"
      class={cn(actionButton({intent: local.intent ?? 'neutral'}), local.class)}
      {...rest}
    />
  )
}
