import {For, Show, type JSX} from 'solid-js'
import {useQuery, type ConcivClient} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {formatDuration} from './format.js'
import {Empty, LIST, Loaded, META, ROW, type SectionProps} from './loaded.js'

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
    props.job.time.completed === undefined
      ? 'Still running'
      : formatDuration(props.job.time.completed - props.job.time.started)
  return (
    <li class={ROW}>
      <div class="text-chat-sm flex gap-2 min-w-0 items-center">
        <props.ui.StatusDot tone={STATUS[props.job.status].tone} />
        <span class="text-chat-text font-medium shrink-0">{STATUS[props.job.status].label}</span>
        <span class="text-chat-text-2 min-w-0 truncate">{props.job.title ?? KIND_LABEL[props.job.kind]}</span>
        <span class="text-chat-xs text-chat-text-3 ms-auto shrink-0">
          <props.ui.RelativeTime value={new Date(props.job.time.started)} />
        </span>
      </div>
      <div class={META}>
        <span>{KIND_LABEL[props.job.kind]}</span>
        <span class="tabular-nums">{duration()}</span>
      </div>
      <Show when={props.job.kind === 'shell' ? props.job.command : undefined}>
        {(command) => (
          <code class="text-chat-xs text-chat-text-2 font-chat-mono px-1.5 py-1 rounded-chat-surface-md bg-chat-sunken break-anywhere">
            {command()}
          </code>
        )}
      </Show>
    </li>
  )
}

export function JobsSection(props: SectionProps & {sessionId: string}): JSX.Element {
  const jobs = useQuery(() => props.utils().jobs.list.queryOptions({input: {sessionId: props.sessionId}}))
  return (
    <div class="flex flex-col gap-2 min-w-0">
      <p class="text-chat-xs text-chat-text-3 m-0">The jobs of this session</p>
      <Loaded ui={props.ui} what="jobs" data={jobs.data} error={jobs.error} onRetry={() => void jobs.refetch()}>
        {(data) => (
          <Show when={data().data.length > 0} fallback={<Empty>This session has run no jobs.</Empty>}>
            <ul aria-label="Jobs" class={LIST}>
              <For each={data().data.toSorted((left, right) => right.time.started - left.time.started)}>
                {(job) => <JobEntry ui={props.ui} job={job} />}
              </For>
            </ul>
          </Show>
        )}
      </Loaded>
    </div>
  )
}
