import {createMemo, Show, type JSX} from 'solid-js'
import {useQuery, type ConcivClient} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {formatDuration} from './format.js'
import {Empty, Loaded, Parts, SECTION, type SectionProps} from './loaded.js'

const ROW_SIZE = 72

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

function JobEntry(props: {ui: InternalUi; job: JobRow}): JSX.Element {
  const duration = () =>
    props.job.time.completed === undefined ? '' : formatDuration(props.job.time.completed - props.job.time.started)
  return (
    <props.ui.SettingsRow
      title={
        <>
          <props.ui.StatusDot tone={STATUS[props.job.status].tone} />
          <span class="min-w-0 truncate">{props.job.title ?? KIND_LABEL[props.job.kind]}</span>
        </>
      }
      description={
        <>
          <Parts values={[STATUS[props.job.status].label, KIND_LABEL[props.job.kind], duration()]} />
          <Show when={props.job.kind === 'shell' ? props.job.command : undefined}>
            {(command) => <code class="font-chat-mono block break-anywhere">{command()}</code>}
          </Show>
        </>
      }
    >
      <span class="text-chat-xs text-chat-text-3 shrink-0">
        <props.ui.RelativeTime value={new Date(props.job.time.started)} />
      </span>
    </props.ui.SettingsRow>
  )
}

export function JobsSection(props: SectionProps & {sessionId: string}): JSX.Element {
  const jobs = useQuery(() => props.utils().jobs.list.queryOptions({input: {sessionId: props.sessionId}}))
  return (
    <div class={SECTION}>
      <p class="text-chat-xs text-chat-text-3 m-0 shrink-0">The jobs of this session</p>
      <Loaded ui={props.ui} what="jobs" data={jobs.data} error={jobs.error} onRetry={() => void jobs.refetch()}>
        {(data) => {
          const rows = createMemo(() => data().data.toSorted((left, right) => right.time.started - left.time.started))
          return (
            <Show when={rows().length > 0} fallback={<Empty>This session has run no jobs.</Empty>}>
              <props.ui.VirtualList label="Jobs" rows={rows()} readKey={(job) => job.id} readSize={() => ROW_SIZE}>
                {(job) => <JobEntry ui={props.ui} job={job} />}
              </props.ui.VirtualList>
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
