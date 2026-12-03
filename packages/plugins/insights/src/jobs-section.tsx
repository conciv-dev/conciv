import {createMemo, Show, type JSX} from 'solid-js'
import {useQuery, type ConcivClient} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {formatDuration} from './format.js'
import {Empty, Loaded, SECTION, type SectionProps} from './loaded.js'
import {Table, type Column} from './table.js'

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

function jobColumns(ui: InternalUi): Column<JobRow>[] {
  return [
    {id: 'title', header: 'Title', cell: (job) => job.title ?? KIND_LABEL[job.kind]},
    {
      id: 'status',
      header: 'Status',
      width: 96,
      cell: (job) => (
        <span class="inline-flex gap-1.5 items-center">
          <ui.StatusDot tone={STATUS[job.status].tone} />
          {STATUS[job.status].label}
        </span>
      ),
    },
    {
      id: 'started',
      header: 'Started',
      width: 96,
      cell: (job) => <ui.RelativeTime value={new Date(job.time.started)} />,
    },
    {id: 'kind', header: 'Kind', width: 88, shownFrom: 'xl', cell: (job) => KIND_LABEL[job.kind]},
    {
      id: 'duration',
      header: 'Duration',
      width: 80,
      shownFrom: '2xl',
      cell: (job) => <span class="tabular-nums">{formatDuration(jobDuration(job))}</span>,
    },
    {
      id: 'command',
      header: 'Command',
      shownFrom: 'md',
      cell: (job) => <code class="font-chat-mono">{job.kind === 'shell' ? job.command : ''}</code>,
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
              <Table ui={props.ui} label="Jobs" rows={rows()} columns={columns()} />
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
