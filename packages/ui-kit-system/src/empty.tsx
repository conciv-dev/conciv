import {splitProps, type JSX} from 'solid-js'
import {ark, type HTMLArkProps} from '@ark-ui/solid/factory'
import {cva} from 'class-variance-authority'

type EmptyMediaVariant = 'icon' | 'default'

const ROOT =
  '@container flex flex-1 flex-col w-full min-w-0 border-dashed rounded-lg font-sans text-center text-balance'
const LAYOUT = 'flex flex-1 flex-col items-center justify-center gap-6 min-w-0 @3xs:p-4 @sm:p-6 @md:p-12'
const HEADER = 'flex flex-col items-center gap-2 max-w-sm text-center'
const MEDIA_SLOT = 'flex shrink-0 justify-center pb-2'
const mediaClass = cva('flex shrink-0 items-center justify-center svg:pointer-events-none svg:shrink-0', {
  variants: {
    variant: {
      default: 'bg-transparent',
      icon: 'size-10 rounded-lg bg-hover color-base svg:size-6',
    },
  },
  defaultVariants: {variant: 'default'},
})
const TITLE = 'text-base color-base font-medium tracking-tight'
const DESCRIPTION = 'text-xs color-faint leading-relaxed'
const CONTENT = 'flex flex-col items-center gap-4 w-full max-w-sm min-w-0 text-xs text-balance'

function Root(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  return (
    <ark.div data-slot="empty" {...rest} class={`${ROOT}  ${local.class ?? ''}`}>
      <div class={LAYOUT}>{local.children}</div>
    </ark.div>
  )
}

function Header(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-header" {...rest} class={`${HEADER}  ${local.class ?? ''}`} />
}

function Media(props: HTMLArkProps<'div'> & {variant?: EmptyMediaVariant}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'variant', 'children'])
  return (
    <ark.div data-slot="empty-icon" data-variant={local.variant ?? 'default'} {...rest} class={MEDIA_SLOT}>
      <div class={mediaClass({variant: local.variant, class: local.class})}>{local.children}</div>
    </ark.div>
  )
}

function Title(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-title" {...rest} class={`${TITLE}  ${local.class ?? ''}`} />
}

function Description(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-description" {...rest} class={`${DESCRIPTION}  ${local.class ?? ''}`} />
}

function Content(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.div data-slot="empty-content" {...rest} class={`${CONTENT}  ${local.class ?? ''}`} />
}

export const Empty = {Root, Header, Media, Title, Description, Content}
