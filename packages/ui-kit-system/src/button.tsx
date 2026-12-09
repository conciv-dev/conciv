import {createMemo, splitProps, type ComponentProps, type JSX} from 'solid-js'
import {cva} from 'class-variance-authority'
import {useMachine} from './agent/use-machine.js'
import {callHandler} from './call-handler.js'
import {CAP_TEXT, CapText} from './cap-text.js'
import * as zagButton from './machines/button/button.js'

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
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg' | 'bare' | 'none'

export const buttonClass = cva(
  'inline-flex items-center justify-center svg:block svg:shrink-0 cursor-pointer trans-press border border-solid disabled:opacity-50 disabled:cursor-not-allowed press-scale',
  {
    variants: {
      variant: {
        solid: 'border-transparent bg-chat-accent text-chat-on-accent hover:bg-chat-accent-hover',
        ghost: 'border-transparent bg-transparent text-chat-text-2 hover:text-chat-text hover:bg-chat-fill-strong',
        outline: 'border-chat-line bg-chat-fill text-chat-text hover:bg-chat-fill-strong',
        danger: 'border-transparent bg-chat-danger text-chat-on-accent hover:bg-chat-danger-hover',
        warn: 'border-transparent bg-chat-warn text-chat-on-color hover:bg-chat-warn-hover',
        'accent-soft': 'border-chat-accent-line bg-chat-accent-08 text-chat-text hover:bg-chat-accent-20',
        'outline-danger':
          'border-chat-line-2 bg-transparent text-chat-text hover:border-chat-danger hover:text-chat-danger-text hover:bg-transparent',
        panel: 'border-chat-line bg-chat-panel text-chat-text hover:bg-chat-fill-strong',
        link: 'border-transparent bg-transparent text-chat-accent-link underline underline-offset-3 hover:text-chat-accent-hi',
        plain: 'border-transparent bg-transparent',
      },
      size: {
        xs: 'font-chat focus-ring text-chat-xs leading-4 rounded-chat-surface-sm pad-optical-1 svg:icon-line',
        sm: 'font-chat focus-ring text-chat-sm leading-5 rounded-chat-surface-sm pad-optical-1 svg:icon-line',
        md: 'font-chat focus-ring text-chat-md leading-5 rounded-chat-surface-md pad-optical-1.5 svg:icon-line',
        lg: 'font-chat focus-ring text-chat-md leading-5 rounded-chat-surface-md pad-optical-2.25 svg:icon-line',
        'icon-xs': 'font-chat focus-ring text-chat-xs leading-4 rounded-chat-surface-sm pad-optical-1 svg:icon-line',
        'icon-sm': 'font-chat focus-ring text-chat-sm leading-5 rounded-chat-surface-sm pad-optical-1 svg:icon-line',
        icon: 'font-chat focus-ring text-chat-md leading-5 rounded-chat-surface-md pad-optical-1.5 svg:icon-line',
        'icon-lg': 'font-chat focus-ring text-chat-md leading-5 rounded-chat-surface-md pad-optical-2.25 svg:icon-line',
        bare: 'font-chat focus-ring gap-1.5 text-chat-sm p-0',
        none: 'gap-1.5',
      },
    },
    defaultVariants: {variant: 'solid', size: 'md'},
  },
)

export function Button(
  props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & {variant?: ButtonVariant; size?: ButtonSize},
): JSX.Element {
  const [local, rest] = splitProps(props, ['variant', 'size', 'class', 'id', 'type', 'disabled', 'onClick', 'children'])
  const service = useMachine({
    machine: zagButton,
    props: {
      get id() {
        return local.id
      },
      get ids() {
        return local.id === undefined ? undefined : {root: local.id}
      },
      get type() {
        return local.type ?? 'button'
      },
      get disabled() {
        return local.disabled
      },
      action: (event) => callHandler({handler: local.onClick, event}),
    },
  })
  const api = createMemo(() => zagButton.connect(service, service.normalize))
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

export function ButtonLabel(props: ComponentProps<'span'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <span {...rest} class={`${CAP_TEXT}  ${local.class ?? ''}`} />
}
