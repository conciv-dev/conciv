import {useContext} from 'solid-js'
import {createSimpleContext} from '@internal/frontend-utils'
import {type Accessor, createSignal, onCleanup} from 'solid-js'
import {REDUCED_MOTION_QUERY} from '@internal/uno-preset/media'
import {useEnvironmentContext} from '@ark-ui/solid/environment'

function followReducedMotion(): Accessor<boolean> {
  const view = useEnvironmentContext()().getDocument().defaultView
  if (!view?.matchMedia) return () => false
  const query = view.matchMedia(REDUCED_MOTION_QUERY)
  const [matches, setMatches] = createSignal(query.matches)
  const answer = (event: MediaQueryListEvent): void => void setMatches(event.matches)
  query.addEventListener('change', answer)
  onCleanup(() => query.removeEventListener('change', answer))
  return matches
}

const {context: ReducedMotionContext, provider: ReducedMotionProvider} = createSimpleContext({
  name: 'ReducedMotion',
  gate: false,
  init: followReducedMotion,
})

export {ReducedMotionProvider}

export function prefersReducedMotion(): boolean {
  return useContext(ReducedMotionContext)?.value() ?? false
}
