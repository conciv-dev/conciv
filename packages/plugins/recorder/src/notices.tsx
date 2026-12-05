import type {JSX} from 'solid-js'
import {usePlugin} from '@conciv/frontend-plugin-api'

export function RecorderLoading(props: {text: string}): JSX.Element {
  const ctx = usePlugin()
  return (
    <div role="status" class="flex flex-1 flex-col anim-pending">
      <ctx.ui.Empty icon={<ctx.ui.Loader size="small" />} title={props.text} />
    </div>
  )
}

export function RecorderErrorNotice(props: {retry: () => void; text?: string}): JSX.Element {
  const ctx = usePlugin()
  return (
    <div role="alert" class="flex flex-1 flex-col">
      <ctx.ui.Empty icon={<ctx.ui.Icon name="circle-alert" />} title={props.text ?? 'Could not load the recording.'}>
        <ctx.ui.Button variant="neutral" size="small" onClick={() => props.retry()}>
          Retry
        </ctx.ui.Button>
      </ctx.ui.Empty>
    </div>
  )
}
