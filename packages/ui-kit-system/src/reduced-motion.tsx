import {isServer} from 'solid-js/web'
import {REDUCED_MOTION_QUERY} from '@internal/uno-preset/media'
import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {makeEventListener} from '@solid-primitives/event-listener'
import {type Accessor, createSignal, type JSX, onCleanup, type ParentProps} from 'solid-js'

const publishedChange = Symbol('conciv.reduced-motion')

type NotifyingDocument = Document & {[publishedChange]?: Accessor<boolean>}

function environmentDocument(): NotifyingDocument | undefined {
  if (isServer) return undefined
  return useEnvironmentContext()().getDocument()
}

function reducedMotionQuery(ownerDocument: NotifyingDocument | undefined): MediaQueryList | undefined {
  const view = ownerDocument?.defaultView
  if (!view?.matchMedia) return undefined
  return view.matchMedia(REDUCED_MOTION_QUERY)
}

function publishChanges(): void {
  const ownerDocument = environmentDocument()
  const query = reducedMotionQuery(ownerDocument)
  if (!ownerDocument || !query) return
  const [matches, setMatches] = createSignal(query.matches)
  makeEventListener(query, 'change', (event) => setMatches(event.matches))
  ownerDocument[publishedChange] = matches
  onCleanup(() => {
    if (ownerDocument[publishedChange] === matches) delete ownerDocument[publishedChange]
  })
}

export function ReducedMotionProvider(props: ParentProps): JSX.Element {
  publishChanges()
  return <>{props.children}</>
}

export function prefersReducedMotion(): boolean {
  const ownerDocument = environmentDocument()
  const query = reducedMotionQuery(ownerDocument)
  if (!query) return false
  ownerDocument?.[publishedChange]?.()
  return query.matches
}
