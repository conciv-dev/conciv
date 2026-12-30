import {Clawd} from './clawd/clawd.js'
import {type JSX, Show} from 'solid-js'
import Plug from 'lucide-solid/icons/plug'

export function AgentIcon(props: {harnessId: string}): JSX.Element {
  return (
    <Show when={props.harnessId === 'claude'} fallback={<Plug class="block shrink-0" aria-hidden="true" />}>
      <Clawd class="h-3.5 w-auto block shrink-0" />
    </Show>
  )
}
