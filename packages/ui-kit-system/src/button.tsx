import {createMemo, splitProps, type JSX} from 'solid-js'
import {cva} from 'class-variance-authority'
import {useMachine} from './agent/use-machine.js'
import * as zagButton from './machines/button/button.js'

export type ButtonVariant =
  | 'solid'
  | 'ghost'
  | 'outline'
  | 'danger'
  | 'accent-soft'
  | 'outline-danger'
  | 'panel'
  | 'link'
  | 'plain'
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg' | 'bare' | 'none'

const button = cva(
  'inline-flex items-center justify-center gap-1.5 [&_svg]:block [&_svg]:shrink-0 cursor-pointer trans-btn [border-width:1px] [border-style:solid] disabled:opacity-50 disabled:cursor-not-allowed active:not-disabled:[transform:scale(0.97)]',
  {
    variants: {
      variant: {
        solid: 'border-transparent bg-chat-accent text-chat-on-accent hover:bg-chat-accent-hi',
        ghost: 'border-transparent bg-transparent text-chat-text-2 hover:text-chat-text hover:bg-chat-fill-strong',
        outline: 'border-chat-line bg-chat-fill text-chat-text hover:bg-chat-fill-strong',
        danger: 'border-transparent bg-chat-danger text-chat-on-accent hover:opacity-90',
        'accent-soft': 'border-chat-accent-line bg-chat-accent-08 text-chat-text hover:bg-chat-accent-20',
        'outline-danger':
          'border-chat-line-2 bg-transparent text-chat-text hover:border-chat-danger hover:text-chat-danger hover:bg-transparent',
        panel: 'border-chat-line bg-chat-panel text-chat-text hover:bg-chat-fill-strong',
        link: 'border-transparent bg-transparent text-chat-accent-link underline underline-offset-2 hover:text-chat-accent-hi',
        plain: 'border-transparent bg-transparent',
      },
      size: {
        xs: 'font-chat focus-ring text-[0.6875rem] leading-4 rounded-chat-surface-sm py-0.75 px-2',
        sm: 'font-chat focus-ring text-[0.75rem] leading-5 rounded-chat-surface-sm py-0.75 px-2.5',
        md: 'font-chat focus-ring text-[0.8125rem] leading-5 rounded-chat-surface-md py-1.25 px-3',
        lg: 'font-chat focus-ring text-[0.8125rem] leading-5 rounded-chat-surface-md py-1.75 px-4',
        'icon-xs': 'font-chat focus-ring rounded-chat-surface-sm size-6',
        'icon-sm': 'font-chat focus-ring rounded-chat-surface-sm size-7',
        icon: 'font-chat focus-ring rounded-chat-surface-md size-8',
        'icon-lg': 'font-chat focus-ring rounded-chat-surface-md size-9',
        bare: 'font-chat focus-ring text-[0.75rem] p-0',
        none: '',
      },
    },
    defaultVariants: {variant: 'solid', size: 'md'},
  },
)

export function Button(
  props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant
    size?: ButtonSize
    focusableWhenDisabled?: boolean
    pendingAnnouncement?: string
  },
): JSX.Element {
  const [local, rest] = splitProps(props, [
    'variant',
    'size',
    'class',
    'id',
    'type',
    'disabled',
    'onClick',
    'focusableWhenDisabled',
    'pendingAnnouncement',
  ])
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
      get focusableWhenDisabled() {
        return local.focusableWhenDisabled
      },
      get pendingAnnouncement() {
        return local.pendingAnnouncement
      },
      action: (event) => {
        const handler = local.onClick
        if (typeof handler === 'function') {
          return handler(event)
        }
        return handler?.[0](handler[1], event)
      },
    },
  })
  const api = createMemo(() => zagButton.connect(service, service.normalize))
  return (
    <button
      {...api().getRootProps()}
      class={button({variant: local.variant, size: local.size, class: local.class})}
      {...rest}
    />
  )
}
