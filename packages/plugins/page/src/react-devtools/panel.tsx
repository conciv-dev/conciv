import {For, onMount, Show, type JSX} from 'solid-js'
import {
  describeAction,
  describeSlot,
  panelDecision,
  panelFacts,
  panelObserved,
  type PanelState,
  type Reader,
} from './panel-machine.js'
import {useDevtoolsSession} from './session.js'

const READERS: Readonly<Record<Reader, string>> = {
  hook: 'read through the renderer the hook on the page already carries',
  'page-react': "read through the page's own React module",
  none: 'none of them readable',
}

function counts(state: PanelState): string {
  const observed = panelObserved(state)
  const found = `${observed?.counts.readable ?? 0} of ${observed?.counts.registered ?? 0} registered are readable`
  const facts = panelFacts(state)
  return facts === undefined ? found : `${found}, ${READERS[facts.through]}`
}

function frameState(state: PanelState): string {
  if (state.status === 'framing') return 'loaded, waiting for its ready message'
  return state.status === 'showing' ? 'ready, and the tree has arrived' : 'ready, and no tree has arrived yet'
}

function headline(state: PanelState): string {
  if (state.status === 'failed' && state.failure.where === 'frame')
    return `React DevTools failed while reading a component: ${state.failure.because} — the panel stayed open. Select another component, or reopen the tab to rebuild the tree.`
  if (state.status === 'declined') return state.because
  if (state.status === 'failed')
    return `The panel could not reach a renderer it may run a component under: ${state.failure.because}`
  if (panelFacts(state)?.through === 'none')
    return "Neither the hook on this page nor the page's own React module gives the panel a renderer it may run a component under, so it has not attached."
  return 'React DevTools has no tree yet. What the panel found:'
}

function lines(state: PanelState): readonly (readonly [string, string])[] {
  const observed = panelObserved(state)
  const decision = panelDecision(state)
  const hook: readonly [string, string] = [
    'Hook on the page',
    observed === undefined ? 'unreadable' : describeSlot(observed.slot),
  ]
  if (decision === undefined) return [hook, ['Renderers', counts(state)]]
  return [
    hook,
    ['What conciv did', describeAction(decision.action)],
    ['Renderers', counts(state)],
    ['Roots handed over', String(panelFacts(state)?.roots ?? 0)],
    ['Frame', frameState(state)],
  ]
}

function DevtoolsReport(props: {readonly state: PanelState}): JSX.Element {
  return (
    <div class="text-sm color-base font-mono p-2.5 border-t border-base border-solid flex flex-col gap-1">
      <span class="color-muted">{headline(props.state)}</span>
      <For each={lines(props.state)}>
        {([label, value]) => (
          <span>
            <span class="color-muted">{label}: </span>
            {value}
          </span>
        )}
      </For>
    </div>
  )
}

export function ReactDevtoolsPane(): JSX.Element {
  const session = useDevtoolsSession()
  onMount(() => session.send({type: 'frame.mounted'}))

  return (
    <div class="flex flex-col h-full min-h-0 w-full">
      <Show when={session.state().status !== 'declined'}>{session.frame}</Show>
      <Show when={session.state().status !== 'showing'}>
        <DevtoolsReport state={session.state()} />
      </Show>
    </div>
  )
}
