import {cn} from './utils/cn.js'
import {Presence as Ark} from '@ark-ui/solid/presence'
import {type ComponentProps, splitProps} from 'solid-js'

const PRESENCE = 'data-open:anim-presence-in data-closed:anim-presence-out'

export function Presence(props: ComponentProps<typeof Ark> & {motion?: string}) {
  const [local, rest] = splitProps(props, ['class', 'motion'])
  return <Ark {...rest} class={cn(local.motion ?? PRESENCE, local.class)} />
}
