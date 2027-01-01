import {cn} from './utils/cn.js'
import {LayerPortal} from './layer-portal.js'
import {useDocumentLayerStack} from './layer-stack.js'
import type {Accessor, Component, JSX} from 'solid-js'

type Positioned = {class?: string | undefined}
type LayerApi = {
  open: boolean
  exiting?: boolean
  deferEscape?: boolean
  setOpen: (open: boolean) => void
  dismissOnEscape?: (event: KeyboardEvent) => void
  closeOnEscape?: boolean | undefined
  onEscapeKeyDown?: ((event: KeyboardEvent) => void) | undefined
}
type LayerParts<P extends Positioned> = {
  Positioner: Component<P>
  Context: Component<{children: (api: Accessor<LayerApi>) => JSX.Element}>
}

export function placedPositioner<P extends Positioned>({Positioner, Context}: LayerParts<P>, base = ''): Component<P> {
  return (props) => (
    <Context>
      {(api) => {
        useDocumentLayerStack().enter(
          (event) => {
            const layer = api()
            if (event) layer.onEscapeKeyDown?.(event)
            if (event?.defaultPrevented || layer.closeOnEscape === false) return
            if (event && layer.dismissOnEscape) layer.dismissOnEscape(event)
            else layer.setOpen(false)
          },
          {
            ownsEscape: false,
            isOpen: () => api().open && !api().exiting,
            deferEscape: () => api().deferEscape === true,
          },
        )
        return <Positioner {...props} class={cn(base, props.class) || undefined} />
      }}
    </Context>
  )
}

export function layeredPositioner<P extends Positioned>(parts: LayerParts<P>, base = ''): Component<P> {
  const Placed = placedPositioner(parts, base)
  return (props) => (
    <LayerPortal>
      <Placed {...props} />
    </LayerPortal>
  )
}
