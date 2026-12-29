import {For, type JSX} from 'solid-js'
import {describePlan, describeSlot, type HookPlan, type HookSlot} from './slot-machine.js'
import type {Reading} from './slot.js'
import type {WallState} from './wall.js'

export type PanelReport = {
  readonly slot: HookSlot
  readonly plan: HookPlan
  readonly wall: WallState
  readonly reading: Reading | undefined
  readonly unreachable: string | undefined
}

const READERS: Readonly<Record<Reading['through'], string>> = {
  hook: 'read through the renderer the hook on the page already carries',
  'page-react': "read through the page's own React module",
  none: 'none of them readable',
}

function counts(report: PanelReport): string {
  const {readable, renderers} = report.slot.kind === 'absent' ? {readable: 0, renderers: 0} : report.slot
  const found = `${readable} of ${renderers} registered are readable`
  const reading = report.reading
  return reading === undefined ? found : `${found}, ${READERS[reading.through]}`
}

function frameState(report: PanelReport): string {
  if (!report.wall.ready) return 'loaded, waiting for its ready message'
  return report.wall.tree ? 'ready, and the tree has arrived' : 'ready, and no tree has arrived yet'
}

function headline(report: PanelReport): string {
  if (report.wall.failure !== undefined)
    return `React DevTools failed while reading a component: ${report.wall.failure} — the panel stayed open. Select another component, or reopen the tab to rebuild the tree.`
  if (report.plan.action === 'decline') return report.plan.because
  if (report.unreachable !== undefined)
    return `The panel could not reach a renderer it may run a component under: ${report.unreachable}`
  if (report.reading?.through === 'none')
    return "Neither the hook on this page nor the page's own React module gives the panel a renderer it may run a component under, so it has not attached."
  return 'React DevTools has no tree yet. What the panel found:'
}

function lines(report: PanelReport): readonly (readonly [string, string])[] {
  if (report.plan.action === 'decline')
    return [
      ['Hook on the page', describeSlot(report.slot)],
      ['Renderers', counts(report)],
    ]
  return [
    ['Hook on the page', describeSlot(report.slot)],
    ['What conciv did', describePlan(report.plan)],
    ['Renderers', counts(report)],
    ['Roots handed over', String(report.reading?.roots ?? 0)],
    ['Frame', frameState(report)],
  ]
}

export function DevtoolsReport(props: {readonly report: PanelReport}): JSX.Element {
  return (
    <div class="text-sm color-base font-mono p-2.5 border-t border-base border-solid flex flex-col gap-1">
      <span class="color-muted">{headline(props.report)}</span>
      <For each={lines(props.report)}>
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
