import {For, type JSX} from 'solid-js'
import type {HookReport} from './react-devtools-hook.js'

export type FrameReport = {
  loaded: boolean
  ready: boolean
  pageReact: boolean
  renderers: number
  toFrame: number
  fromFrame: number
  operations: number
  waitedMs: number
  failed: string
}

export type PanelReport = {
  state: string
  hook: HookReport
  frame: FrameReport
}

function seconds(ms: number): string {
  return `${Math.round(ms / 100) / 10}s`
}

function renderers(report: PanelReport): string {
  const {renderers: registered, readable, interfaces} = report.hook
  const counted = `${readable} of ${registered} registered are readable, ${interfaces} attached`
  if (report.state === 'joined') return `${counted}, read through the hook already on the page`
  if (report.frame.pageReact) return `${counted}, read through the page's own React module`
  if (!report.frame.ready) return counted
  return `${counted}, none of them the page's`
}

function wall(report: PanelReport): string {
  if (!report.frame.loaded) return 'the frame has not loaded'
  if (!report.frame.ready) return 'loaded, waiting for its ready message'
  return `ready, ${report.frame.toFrame} sent to it, ${report.frame.fromFrame} received from it`
}

function headline(report: PanelReport): string {
  if (report.frame.failed !== '')
    return `React DevTools failed while reading a component: ${report.frame.failed} — the panel stayed open. Select another component, or reopen the tab to rebuild the tree.`
  if (report.state === 'conflict')
    return 'Another React DevTools panel is open on this page and is driving it. Close it to use this one; conciv will not attach a second agent while it is running.'
  if (report.frame.ready && !report.frame.pageReact)
    return "The page's own React is not reachable, so inspecting a component would run it under the wrong copy of React. The panel has not attached."
  return 'React DevTools has no tree yet. What the panel found:'
}

function lines(report: PanelReport): readonly (readonly [string, string])[] {
  if (report.state === 'conflict')
    return [
      ['Hook on the page', report.hook.incumbent],
      ['Its agent', report.hook.foreignAgent ? 'running' : 'not started'],
      ['Renderers', `${report.hook.readable} of ${report.hook.renderers} registered are readable`],
    ]
  return [
    ['Hook on the page', `${report.hook.incumbent}, ${report.state}`],
    ['Renderers', renderers(report)],
    ['Roots handed over', String(report.hook.roots)],
    ['Frame', wall(report)],
    ['Tree data', report.frame.operations === 0 ? 'none has arrived' : `${report.frame.operations} updates`],
    ['Waiting', seconds(report.frame.waitedMs)],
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
