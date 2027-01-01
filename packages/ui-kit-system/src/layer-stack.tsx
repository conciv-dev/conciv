import {createSimpleContext} from '@internal/frontend-utils'
import {createStore, reconcile, unwrap} from 'solid-js/store'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {createEventListener} from '@solid-primitives/event-listener'
import {createMemo, createRenderEffect, createRoot, onCleanup, useContext} from 'solid-js'
import {
  escapeTarget,
  type Layer,
  type LayerStackEvent,
  type LayerStackState,
  transitionLayers,
} from './layer-stack-machine.js'

type Dismiss = (event?: KeyboardEvent) => void

type LayerStack = {
  readonly state: LayerStackState
  enter: (dismiss: Dismiss, layer: Layer) => void
  escape: (event?: KeyboardEvent) => boolean
}

const documentLayers = Symbol('conciv.layers')
type LayerDocument = Document & {
  [documentLayers]?: {stack: LayerStack; users: number; dispose: () => void}
}

const {context: LayerStackContext, provider: LayerStackProvider} = createSimpleContext({
  name: 'LayerStack',
  gate: false,
  init: shareLayerStack,
})

function useLayerStack() {
  return useContext(LayerStackContext)?.value
}

export function useDocumentLayerStack() {
  return useLayerStack() ?? shareLayerStack()
}

export function useEscapeOwner(active: () => boolean, dismiss: Dismiss): void {
  const stack = useDocumentLayerStack()
  const isOpen = createMemo(active)
  createRenderEffect(() => {
    if (isOpen()) stack.enter(dismiss, {ownsEscape: true, isOpen})
  })
}

function shareLayerStack() {
  const doc: LayerDocument = useEnvironmentContext()().getDocument()
  const shared = (doc[documentLayers] ??= createRoot(
    (dispose) => ({stack: createLayerStack(doc), users: 0, dispose}),
    null,
  ))
  shared.users++
  onCleanup(() => {
    shared.users--
    if (shared.users > 0) return
    delete doc[documentLayers]
    shared.dispose()
  })
  return shared.stack
}

function createLayerStack(doc: Document): LayerStack {
  const [state, setState] = createStore<LayerStackState>({issued: 0, entries: []})
  const dismissals = new Map<number, Dismiss>()

  function dispatch(event: LayerStackEvent) {
    const previous = unwrap(state)
    const next = transitionLayers(event, previous)
    if (next !== previous) setState(reconcile(next))
    return next.issued
  }

  const stack: LayerStack = {
    state,
    enter(dismiss, layer) {
      const id = dispatch({type: 'open', ...layer})
      dismissals.set(id, dismiss)
      const open = createMemo(layer.isOpen)
      createRenderEffect(() => {
        if (open()) dispatch({type: 'activate', id})
      })
      onCleanup(() => {
        dispatch({type: 'close', id})
        dismissals.delete(id)
        dispatch({type: 'closed', id})
      })
    },
    escape(event) {
      const id = escapeTarget(unwrap(stack.state))
      if (id === undefined) return false
      dismissals.get(id)?.(event)
      return true
    },
  }

  createEventListener(
    doc,
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing) return
      const target = event.composedPath()[0] ?? event.target
      if (target && 'closest' in target && typeof target.closest === 'function' && target.closest('[data-owns-escape]'))
        return
      if (!stack.escape(event)) return
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    {capture: true},
  )

  return stack
}

export {LayerStackProvider, useLayerStack}
