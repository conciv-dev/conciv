import {splitProps, type JSX} from 'solid-js'
import {ark, type HTMLArkProps} from '@ark-ui/solid/factory'
import {cva} from 'class-variance-authority'

type EmptyMediaVariant = 'icon' | 'default'

const root = cva(
  '@container flex flex-1 flex-col w-full min-w-0 border-dashed rounded-chat-surface-md font-chat text-center text-balance',
)
const LAYOUT = 'flex flex-1 flex-col items-center justify-center gap-6 min-w-0 @3xs:p-4 @sm:p-6 @md:p-12'
const header = cva('flex flex-col items-center gap-2 max-w-sm text-center')
const media = cva('flex shrink-0 items-center justify-center mb-2 [&_svg]:pointer-events-none [&_svg]:shrink-0', {
  variants: {
    variant: {
      default: 'bg-transparent',
      icon: 'flex shrink-0 items-center justify-center size-10 rounded-chat-surface-md bg-chat-fill text-chat-text [&_svg:not([class*=size-])]:size-6',
    },
  },
  defaultVariants: {variant: 'default'},
})
const title = cva('text-chat-lg text-chat-text-hi font-medium tracking-tight')
const description = cva(
  'text-chat-sm text-chat-text-3 leading-relaxed [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-chat-accent',
)
const content = cva('flex flex-col items-center gap-4 w-full max-w-sm min-w-0 text-chat-sm text-balance')

function Root(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <ark.div data-slot="empty" {...rest} class={root({class: local.class})}>
      <div class={LAYOUT}>{local.children}</div>
    </ark.div>
  )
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
      data-variant={local.variant ?? 'default'}
      {...rest}
      class={media({variant: local.variant, class: local.class})}
    />
  )
}

function Title(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-title" {...rest} class={title({class: local.class})} />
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
