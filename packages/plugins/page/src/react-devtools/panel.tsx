import {createMemo, from, onCleanup, onMount, Show, type Accessor, type JSX} from 'solid-js'
import {createKeyed, usePlugin} from '@conciv/frontend-plugin-api'
import type {ReactFiber} from '@conciv/frontend-plugin-api/page'
import {pageErrors} from '../errors/errors.js'
import {DevtoolsReport, type PanelReport} from './report.js'
import {createReading, useDevtoolsSession} from './session.js'
import {showTheme} from './theme.js'
import {createWall, WAITING} from './wall.js'
import type {Negotiation} from './slot.js'

export type PaneProps = {
  readonly roots: () => readonly ReactFiber[]
}

function buildFrame(): HTMLIFrameElement {
  const frame = document.createElement('iframe')
  frame.title = 'React DevTools'
  frame.src = 'about:blank'
  frame.className = 'border-none flex-1 min-h-0 w-full'
  return frame
}

function runInFrame(frame: HTMLIFrameElement, code: string): void {
  const framed = frame.contentDocument
  if (framed === null) throw pageErrors.DEVTOOLS_FRAME_UNAVAILABLE()
  const script = framed.createElement('script')
  script.textContent = code
  framed.head.append(script)
}

function createMounted(): Accessor<boolean | undefined> {
  return from<boolean>((set) => {
    onMount(() => set(true))
    return () => {}
  })
}

function DevtoolsFrame(props: PaneProps & {readonly negotiation: Negotiation}): JSX.Element {
  const ctx = usePlugin()
  const session = useDevtoolsSession()
  const frame = buildFrame()
  const wall = createWall(frame)
  const mounted = createMounted()
  const reading = createReading({
    negotiation: () => props.negotiation,
    ready: () => wall().ready,
    roots: () => props.roots(),
  })

  createKeyed(
    () => (mounted() === true ? session.code() : undefined),
    (code) => runInFrame(frame, code),
  )
  createKeyed(reading.value, (value) => onCleanup(value.stop))
  createKeyed(
    () => ctx.appearance.mode(),
    (mode) => showTheme(frame, mode, ctx.log),
  )

  const report = createMemo<PanelReport>(() => ({
    slot: props.negotiation.slot,
    plan: props.negotiation.plan,
    wall: wall(),
    reading: reading.value(),
    unreachable: reading.failure(),
  }))
  const showing = () => report().wall.tree && report().reading !== undefined

  return (
    <div class="flex flex-col h-full min-h-0 w-full">
      {frame}
      <Show when={!showing() || report().wall.failure !== undefined}>
        <DevtoolsReport report={report()} />
      </Show>
    </div>
  )
}

export function ReactDevtoolsPane(props: PaneProps): JSX.Element {
  const ctx = usePlugin()
  const session = useDevtoolsSession()

  return (
    <Show
      when={session.current()}
      keyed
      fallback={
        <ctx.ui.Callout title="The React DevTools panel could not start" tone="danger">
          Its backend did not load. Reopen the tab to try again.
        </ctx.ui.Callout>
      }
    >
      {(negotiation) => (
        <Show
          when={negotiation.plan.action !== 'decline'}
          fallback={
            <DevtoolsReport
              report={{
                slot: negotiation.slot,
                plan: negotiation.plan,
                wall: WAITING,
                reading: undefined,
                unreachable: undefined,
              }}
            />
          }
        >
          <DevtoolsFrame roots={props.roots} negotiation={negotiation} />
        </Show>
      )}
    </Show>
  )
}
