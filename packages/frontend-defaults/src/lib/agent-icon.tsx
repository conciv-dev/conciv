import {Show, type JSX} from 'solid-js'
import Plug from 'lucide-solid/icons/plug'
import {Clawd} from './clawd/clawd.js'

export function AgentIcon(props: {harnessId: string}): JSX.Element {
  return (
    <Show when={props.harnessId === 'claude'} fallback={<Plug class="size-3 block shrink-0" aria-hidden="true" />}>
      <Clawd class="h-3.5 w-auto block shrink-0" />
    </Show>
  )
}
