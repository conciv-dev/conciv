import {createMemo, Show, type JSX} from 'solid-js'
import {useQuery, type ConcivClient} from '@conciv/client'
import type {InternalDataTableColumn, InternalUi} from '@internal/frontend-app-api'
import {CONTAINER, FittedTable, type ShownFrom} from './fitted-table.js'
import {formatDuration} from './format.js'
import {Empty, Loaded, SECTION, type SectionProps} from './loaded.js'

type JobRow = Awaited<ReturnType<ConcivClient['jobs']['list']>>['data'][number]

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'running'

const STATUS: Record<JobRow['status'], {label: string; tone: Tone}> = {
  running: {label: 'Running', tone: 'running'},
  completed: {label: 'Completed', tone: 'success'},
  error: {label: 'Failed', tone: 'danger'},
  cancelled: {label: 'Cancelled', tone: 'neutral'},
}

const KIND_LABEL: Record<JobRow['kind'], string> = {
  shell: 'Shell',
  subagent: 'Subagent',
  image: 'Image',
  codemode: 'Code',
  'page-queue': 'Page queue',
}

function jobDuration(job: JobRow): number | undefined {
  return job.time.completed === undefined ? undefined : job.time.completed - job.time.started
}

const JOB_SHOWN_FROM: ShownFrom = {command: CONTAINER.md, kind: CONTAINER.xl, duration: CONTAINER['2xl']}

function jobColumns(ui: InternalUi): InternalDataTableColumn<JobRow>[] {
  return [
    {id: 'title', header: 'Title', minSize: 120, accessorFn: (job) => job.title ?? KIND_LABEL[job.kind]},
    {
      id: 'status',
      header: 'Status',
      size: 96,
      accessorFn: (job) => STATUS[job.status].label,
      cell: (context) => (
        <span class="inline-flex gap-1.5 items-center">
          <ui.StatusDot tone={STATUS[context.row.original.status].tone} />
          {STATUS[context.row.original.status].label}
        </span>
      ),
    },
    {
      id: 'started',
      header: 'Started',
      size: 96,
      accessorFn: (job) => job.time.started,
      cell: (context) => <ui.RelativeTime value={new Date(context.row.original.time.started)} />,
    },
    {id: 'kind', header: 'Kind', size: 88, accessorFn: (job) => KIND_LABEL[job.kind]},
    {
      id: 'duration',
      header: 'Duration',
      size: 80,
      accessorFn: (job) => jobDuration(job) ?? 0,
      cell: (context) => <span class="tabular-nums">{formatDuration(jobDuration(context.row.original))}</span>,
    },
    {
      id: 'command',
      header: 'Command',
      minSize: 120,
      accessorFn: (job) => (job.kind === 'shell' ? job.command : ''),
      cell: (context) => <code class="font-chat-mono">{String(context.getValue())}</code>,
    },
  ]
}

export function JobsSection(props: SectionProps & {sessionId: string}): JSX.Element {
  const columns = createMemo(() => jobColumns(props.ui))
  const jobs = useQuery(() => props.utils().jobs.list.queryOptions({input: {sessionId: props.sessionId}}))
  return (
    <div class={SECTION}>
      <p class="text-chat-xs text-chat-text-3 m-0 shrink-0">The jobs of this session</p>
      <Loaded ui={props.ui} what="jobs" data={jobs.data} error={jobs.error} onRetry={() => void jobs.refetch()}>
        {(data) => {
          const rows = createMemo(() => data().data.toSorted((left, right) => right.time.started - left.time.started))
          return (
            <Show when={rows().length > 0} fallback={<Empty>This session has run no jobs.</Empty>}>
              <FittedTable
                ui={props.ui}
                shownFrom={JOB_SHOWN_FROM}
                label="Jobs"
                dense
                rows={rows()}
                columns={columns()}
                getRowId={(job) => job.id}
              />
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
