import * as machine from './panel-machine.js'
import {useDevtoolsSession} from './session.js'
import {For, type JSX, onMount, Show} from 'solid-js'

const REPORT = 'text-sm color-base font-mono p-2.5 border-t border-base border-solid flex flex-col gap-1'

const READERS: Readonly<Record<machine.Reader, string>> = {
  hook: 'read through the renderer the hook on the page already carries',
  'page-react': "read through the page's own React module",
  none: 'none of them readable',
}

const FRAMES: Readonly<Record<string, string>> = {
  framing: 'loaded, waiting for its ready message',
  showing: 'ready, and the tree has arrived',
}

const NO_TREE_YET = 'ready, and no tree has arrived yet'

type Line = readonly [label: string, value: string]

function headline(state: machine.PanelState): string {
  if (state.status === 'failed' && state.failure.where === 'frame')
    return `React DevTools failed while reading a component: ${state.failure.because} — the panel stayed open. Select another component, or reopen the tab to rebuild the tree.`

  if (state.status === 'declined') return state.because

  if (state.status === 'failed')
    return `The panel could not reach a renderer it may run a component under: ${state.failure.because}`

  if (machine.panelFacts(state)?.through === 'none')
    return "Neither the hook on this page nor the page's own React module gives the panel a renderer it may run a component under, so it has not attached."

  return 'React DevTools has no tree yet. What the panel found:'
}

function lines(state: machine.PanelState): readonly Line[] {
  const observed = machine.panelObserved(state)
  const facts = machine.panelFacts(state)
  const counted = `${observed?.counts.readable ?? 0} of ${observed?.counts.registered ?? 0} registered are readable`
  const hook: Line = ['Hook on the page', observed === undefined ? 'unreadable' : machine.describeSlot(observed.slot)]
  const renderers: Line = ['Renderers', facts === undefined ? counted : `${counted}, ${READERS[facts.through]}`]
  const decision = machine.panelDecision(state)

  if (decision === undefined) return [hook, renderers]

  return [
    hook,
    ['What conciv did', machine.describeAction(decision.action)],
    renderers,
    ['Roots handed over', String(facts?.roots ?? 0)],
    ['Frame', FRAMES[state.status] ?? NO_TREE_YET],
  ]
}

function DevtoolsReport(props: {readonly state: machine.PanelState}): JSX.Element {
  return (
    <div class={REPORT}>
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
