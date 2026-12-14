import {splitProps, type ComponentProps} from 'solid-js'
import {ScrollArea as Ark} from '@ark-ui/solid/scroll-area'
import {cn} from './utils/cn.js'

const SCROLLBAR =
  'flex p-0.5 opacity-0 pointer-events-none [transition:opacity_150ms_var(--ease-out)] data-[hover]:opacity-100 data-[scrolling]:opacity-100 data-[hover]:pointer-events-auto data-[scrolling]:pointer-events-auto data-[orientation=vertical]:w-2 data-[orientation=horizontal]:h-2 data-[orientation=vertical]:not-data-[overflow-y]:hidden data-[orientation=horizontal]:not-data-[overflow-x]:hidden'
const THUMB =
  'w-full rounded-pill bg-current color-faint hover:color-muted trans-bg data-[orientation=horizontal]:w-auto data-[orientation=horizontal]:h-full'

function Scrollbar(props: ComponentProps<typeof Ark.Scrollbar>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Scrollbar {...rest} class={cn(SCROLLBAR, local.class)} />
}

function Thumb(props: ComponentProps<typeof Ark.Thumb>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Thumb {...rest} class={cn(THUMB, local.class)} />
}

export const ScrollArea = Object.assign({}, Ark, {Scrollbar, Thumb})
