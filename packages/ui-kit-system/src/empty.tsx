import {splitProps, type JSX} from 'solid-js'
import {ark, type HTMLArkProps} from '@ark-ui/solid/factory'
import {cva} from 'class-variance-authority'
import {cn} from './utils/cn.js'

type EmptyMediaVariant = 'icon' | 'default'

const root = cva(
  '@container flex flex-1 flex-col w-full min-w-0 border-dashed rounded-lg font-sans text-center text-balance',
)
const LAYOUT = 'flex flex-1 flex-col items-center justify-center gap-6 min-w-0 @3xs:p-4 @sm:p-6 @md:p-12'
const header = cva('flex flex-col items-center gap-2 max-w-sm text-center')
const MEDIA_SLOT = 'flex shrink-0 justify-center pb-2'
const media = cva('flex shrink-0 items-center justify-center svg:pointer-events-none svg:shrink-0', {
  variants: {
    variant: {
      default: 'bg-transparent',
      icon: 'flex shrink-0 items-center justify-center size-10 rounded-lg bg-hover color-base svg:size-6',
    },
  },
  defaultVariants: {variant: 'default'},
})
const title = cva('text-lg color-base font-medium tracking-tight')
const description = cva('text-sm color-faint leading-relaxed')
const content = cva('flex flex-col items-center gap-4 w-full max-w-sm min-w-0 text-sm text-balance')

function Root(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <ark.div data-slot="empty" {...rest} class={cn(root(), local.class)}>
      <div class={LAYOUT}>{local.children}</div>
    </ark.div>
  )
}

function Header(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-header" {...rest} class={cn(header(), local.class)} />
}

function Media(props: HTMLArkProps<'div'> & {variant?: EmptyMediaVariant}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'variant', 'children'])
  return (
    <ark.div data-slot="empty-icon" data-variant={local.variant ?? 'default'} {...rest} class={MEDIA_SLOT}>
      <div class={cn(media({variant: local.variant}), local.class)}>{local.children}</div>
    </ark.div>
  )
}

function Title(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-title" {...rest} class={cn(title(), local.class)} />
}

function Description(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-description" {...rest} class={cn(description(), local.class)} />
}

function Content(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-content" {...rest} class={cn(content(), local.class)} />
}

export const Empty = {Root, Header, Media, Title, Description, Content}
