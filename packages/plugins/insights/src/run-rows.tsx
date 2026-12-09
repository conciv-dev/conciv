import type {InternalUi} from '@internal/frontend-app-api'
import type {Tone} from './details.js'
import {Cost, Count, Duration} from './numbers.js'
import type {Run, RunStatus} from './rpc.js'
import type {Column} from './table.js'

export const STATUS_LABEL: Readonly<Record<RunStatus, string>> = {
  running: 'Running',
  interrupted: 'Interrupted',
  completed: 'Completed',
  failed: 'Failed',
  aborted: 'Stopped',
}

export const STATUS_TONE: Readonly<Record<RunStatus, Tone>> = {
  running: 'running',
  interrupted: 'warning',
  completed: 'success',
  failed: 'danger',
  aborted: 'neutral',
}

function totalTokens(run: Run): number | undefined {
  const usage = run.usage
  if (usage === null || (usage.inputTokens === undefined && usage.outputTokens === undefined)) return undefined
  return (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0)
}

export function runColumns(ui: InternalUi): Column<Run>[] {
  return [
    {
      id: 'started',
      header: 'Started',
      width: 96,
      cell: (run) => <ui.RelativeTime value={new Date(run.startedAt)} />,
    },
    {
      id: 'status',
      header: 'Status',
      width: 96,
      cell: (run) => (
        <span class="inline-flex gap-1.5 items-center">
          <ui.StatusDot tone={STATUS_TONE[run.status]} />
          {STATUS_LABEL[run.status]}
        </span>
      ),
    },
    {id: 'model', header: 'Model', cell: (run) => <span class="font-chat-mono">{run.model ?? ''}</span>},
    {
      id: 'cost',
      header: 'Cost',
      width: 72,
      cell: (run) => (
        <span class="tabular-nums">
          <Cost ui={ui} value={run.usage?.totalCostUsd} />
        </span>
      ),
    },
    {id: 'harness', header: 'Harness', width: 88, shownFrom: '2xl', cell: (run) => run.harnessId},
    {
      id: 'duration',
      header: 'Duration',
      width: 80,
      shownFrom: 'xl',
      cell: (run) => (
        <span class="tabular-nums">
          <Duration ui={ui} value={run.durationMs} />
        </span>
      ),
    },
    {
      id: 'tokens',
      header: 'Tokens',
      width: 80,
      shownFrom: '3xl',
      cell: (run) => (
        <span class="tabular-nums">
          <Count ui={ui} value={totalTokens(run)} />
        </span>
      ),
    },
    {
      id: 'error',
      header: 'Error',
      shownFrom: 'md',
      cell: (run) => <span class="text-chat-danger-text">{run.status === 'failed' ? (run.error ?? '') : ''}</span>,
    },
  ]
}
