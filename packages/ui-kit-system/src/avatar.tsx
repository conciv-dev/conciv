import {splitProps, type ComponentProps} from 'solid-js'
import {Avatar as Ark} from '@ark-ui/solid/avatar'
import {cn} from './utils/cn.js'

const ROOT =
  'inline-flex items-center justify-center size-7 rounded-pill overflow-hidden bg-active color-muted text-xs font-sans select-none shrink-0'
const IMAGE = 'size-full object-cover'
const FALLBACK = 'inline-flex items-center justify-center size-full uppercase'

function Root(props: ComponentProps<typeof Ark.Root>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Root {...rest} class={cn(ROOT, local.class)} />
}

function Image(props: ComponentProps<typeof Ark.Image>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Image {...rest} class={cn(IMAGE, local.class)} />
}

function Fallback(props: ComponentProps<typeof Ark.Fallback>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Fallback {...rest} class={cn(FALLBACK, local.class)} />
}

export const Avatar = Object.assign({}, Ark, {Root, Image, Fallback})
