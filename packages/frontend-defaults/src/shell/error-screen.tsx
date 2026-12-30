import {type JSX, Show} from 'solid-js'
import {Button} from '@conciv/ui-kit-system'
import AlertTriangle from 'lucide-solid/icons/triangle-alert'

type ErrorScreenProps = {
  message: string
  detail?: string
  onRetry: () => void
  retryRef?: (element: HTMLButtonElement) => void
}

export function ErrorScreen(props: ErrorScreenProps): JSX.Element {
  return (
    <div
      class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center color-base"
      role="alert"
      data-conciv-error-screen
    >
      <AlertTriangle class="size-8 leading-none color-error" aria-hidden="true" />
      <p class="text-base leading-chat color-muted max-w-2xs">{props.message}</p>
      <Show when={props.detail}>
        <p class="text-sm leading-chat color-faint max-w-2xs">{props.detail}</p>
      </Show>
      <Button variant="outline-danger" onClick={props.onRetry} ref={(element) => props.retryRef?.(element)}>
        Retry
      </Button>
    </div>
  )
}
