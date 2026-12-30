import {cn} from './utils/cn.js'
import type {Component} from 'solid-js'
import {LayerPortal} from './layer-portal.js'

type Positioned = {class?: string | undefined}

/* @__NO_SIDE_EFFECTS__ */
export function placedPositioner<P extends Positioned>(Positioner: Component<P>, base = ''): Component<P> {
  return (props) => <Positioner {...props} class={cn(base, props.class) || undefined} />
}

/* @__NO_SIDE_EFFECTS__ */
export function layeredPositioner<P extends Positioned>(Positioner: Component<P>, base = ''): Component<P> {
  const Placed = placedPositioner(Positioner, base)
  return (props) => (
    <LayerPortal>
      <Placed {...props} />
    </LayerPortal>
  )
}
