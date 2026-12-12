import {createMemo, splitProps, type Accessor, type ComponentProps, type JSX} from 'solid-js'
import {cva} from 'class-variance-authority'
import {useMachine} from './agent/use-machine.js'
import {callHandler} from './call-handler.js'
import {CapText} from './cap-text.js'
import * as zagButton from './machines/button/button.js'
import type {ButtonApi} from './machines/button/button.types.js'

export type ButtonVariant =
  | 'solid'
  | 'ghost'
  | 'outline'
  | 'danger'
  | 'warn'
  | 'accent-soft'
  | 'outline-danger'
  | 'panel'
  | 'link'
  | 'plain'
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'bare' | 'none'

export const BUTTON_MACHINE_PROPS = ['id', 'type', 'disabled', 'onClick'] as const

type UseButtonProps = Pick<JSX.ButtonHTMLAttributes<HTMLButtonElement>, (typeof BUTTON_MACHINE_PROPS)[number]>

const CONTENT = 'font-sans svg:icon-line'

export const buttonClass = cva(
  'inline-flex items-center justify-center focus-ring svg:block svg:shrink-0 cursor-pointer trans-press border border-solid disabled:opacity-50 disabled:cursor-not-allowed press-scale',
  {
    variants: {
      variant: {
        solid: 'border-transparent bg-primary color-inverted hover:bg-primary-hover',
        ghost: 'border-transparent bg-transparent color-muted hover:color-base hover:bg-active',
        outline: 'border-base bg-hover color-base hover:bg-active',
        danger: 'border-transparent bg-error color-inverted hover:bg-error-hover',
        warn: 'border-transparent bg-warning color-inverted hover:bg-warning-hover',
        'accent-soft': 'border-primary-edge bg-primary-soft color-base hover:border-primary',
        'outline-danger':
          'border-strong bg-transparent color-base hover:border-error hover:color-error hover:bg-transparent',
        panel: 'border-base bg-base color-base hover:bg-active',
        link: 'border-transparent bg-transparent color-primary underline underline-offset-3',
        plain: 'border-transparent bg-transparent',
      },
      size: {
        xs: `${CONTENT} text-xs leading-4 rounded-sm pad-optical-1`,
        sm: `${CONTENT} text-xs leading-5 rounded-sm pad-optical-1`,
        md: `${CONTENT} text-sm leading-5 rounded-lg pad-optical-1.5`,
        lg: `${CONTENT} text-sm leading-5 rounded-lg pad-optical-2.25`,
        bare: 'font-sans gap-1.5 text-xs p-0',
        none: '',
      },
    },
    defaultVariants: {variant: 'solid', size: 'md'},
  },
)

export function Button(
  props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & {variant?: ButtonVariant; size?: ButtonSize},
): JSX.Element {
  const [local, machine, rest] = splitProps(props, ['variant', 'size', 'class', 'children'], BUTTON_MACHINE_PROPS)
  const api = useButton(machine)
  return (
    <button
      {...api().getRootProps()}
      class={buttonClass({variant: local.variant, size: local.size, class: local.class})}
      {...rest}
    >
      <CapText>{local.children}</CapText>
    </button>
  )
}

export function useButton(props: UseButtonProps): Accessor<ButtonApi> {
  const service = useMachine({
    machine: zagButton,
    props: {
      get id() {
        return props.id
      },
      get ids() {
        return props.id === undefined ? undefined : {root: props.id}
      },
      get type() {
        return props.type ?? 'button'
      },
      get disabled() {
        return props.disabled
      },
      action: (event) => callHandler({handler: props.onClick, event}),
    },
  })
  return createMemo(() => zagButton.connect(service, service.normalize))
}

export function ButtonLabel(props: ComponentProps<'span'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <span {...rest} class={`cap-text ${local.class ?? ''}`} />
}
