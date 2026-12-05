import {splitProps, type JSX} from 'solid-js'
import {ark, type HTMLArkProps} from '@ark-ui/solid/factory'
import {cva} from 'class-variance-authority'

type EmptyMediaVariant = 'icon' | 'default'

const root = cva(
  'flex flex-1 flex-col items-center justify-center gap-4 min-w-0 min-h-0 p-6 font-chat text-center text-balance anim-rise',
)
const header = cva('flex flex-col items-center gap-1 max-w-80 min-w-0')
const media = cva('flex shrink-0 items-center justify-center mb-2 [&_svg]:pointer-events-none [&_svg]:shrink-0', {
  variants: {
    variant: {
      icon: 'size-10 rounded-chat-surface-md border border-chat-line bg-chat-fill text-chat-text-2 [&_svg]:size-5',
      default: 'bg-transparent',
    },
  },
  defaultVariants: {variant: 'icon'},
})
const title = cva('m-0 text-chat-md text-chat-text-hi font-medium')
const description = cva(
  'text-chat-sm text-chat-text-3 leading-relaxed [&>a]:text-chat-text-2 [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-chat-text',
)
const content = cva('flex flex-wrap items-center justify-center gap-2 w-full max-w-80 min-w-0')

function Root(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty" {...rest} class={root({class: local.class})} />
}

function Header(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-header" {...rest} class={header({class: local.class})} />
}

function Media(props: HTMLArkProps<'div'> & {variant?: EmptyMediaVariant}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'variant'])
  return (
    <ark.div
      data-slot="empty-icon"
      data-variant={local.variant ?? 'icon'}
      aria-hidden="true"
      {...rest}
      class={media({variant: local.variant, class: local.class})}
    />
  )
}

function Title(props: HTMLArkProps<'p'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.p data-slot="empty-title" {...rest} class={title({class: local.class})} />
}

function Description(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-description" {...rest} class={description({class: local.class})} />
}

function Content(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-content" {...rest} class={content({class: local.class})} />
}

export const Empty = {Root, Header, Media, Title, Description, Content}
