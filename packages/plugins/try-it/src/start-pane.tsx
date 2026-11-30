import type {Live, Ui} from '@conciv/frontend-plugin-api'
import {autofocus} from '@solid-primitives/autofocus'
import {Match, Show, Switch, type Accessor, type JSX} from 'solid-js'
import type {SessionStartState} from './session-start.js'
import type {TrySession} from './try-session.js'

type StartPaneProps = {
  ui: Ui
  session: Accessor<Live<TrySession>>
  state: Accessor<SessionStartState>
  onStart: () => void
}

export function StartPane(props: StartPaneProps): JSX.Element {
  const failure = () => {
    const current = props.state()
    return current.status === 'failed' ? current.message : undefined
  }
  return (
    <div ref={autofocus} autofocus tabindex={-1} class="p-5 outline-none flex flex-col gap-3.5 h-full">
      <div class="flex shrink-0 flex-col gap-1.5 anim-rise">
        <h2 class="text-[15px] text-chat-text-hi font-semibold">Drive this page with your agent.</h2>
        <p class="text-[13px] text-chat-text-2 leading-relaxed">
          Your coding agent connects from <span class="text-chat-text font-medium">your</span> machine and takes the
          wheel. Nothing to sign up for.
        </p>
      </div>
      <Switch>
        <Match when={props.session().status === 'inactive'}>
          <p role="status" class="text-[13px] text-chat-text-2">
            A try session cannot start here.
          </p>
        </Match>
        <Match when={props.session().status === 'pending'}>
          <p role="status" class="text-[13px] text-chat-text-2">
            Getting ready…
          </p>
        </Match>
        <Match when={props.session().status === 'active'}>
          <div class="flex flex-col gap-2 items-start">
            <props.ui.Button
              variant="contrast"
              busy={props.state().status === 'starting'}
              disabled={props.state().status === 'starting'}
              onClick={() => props.onStart()}
            >
              {failure() === undefined ? 'Start a session' : 'Try again'}
            </props.ui.Button>
            <Show when={failure()}>
              {(message) => <p class="text-[12px] text-chat-danger leading-relaxed">{message()}</p>}
            </Show>
          </div>
        </Match>
      </Switch>
    </div>
  )
}
