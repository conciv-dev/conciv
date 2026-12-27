import {untrack, type Accessor} from 'solid-js'
import {createSimpleContext} from '@conciv/frontend-plugin-api'

type CanvasView = {
  readonly visible: Accessor<boolean>
  readonly close: () => void
  readonly layer: HTMLElement
}

export const {use: useCanvas, provider: CanvasProvider} = createSimpleContext({
  name: 'Canvas',
  init: (props: CanvasView): CanvasView =>
    untrack(() => ({visible: props.visible, close: props.close, layer: props.layer})),
})
