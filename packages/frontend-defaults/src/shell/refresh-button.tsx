import type {JSX} from 'solid-js'
import RefreshCw from 'lucide-solid/icons/refresh-cw'
import {Button, Tooltip} from '@conciv/ui-kit-system'
import {usePane} from '../app/pane-context.js'

export function RefreshButton(props: {class: string}): JSX.Element {
  const pane = usePane()
  const spinClass = () => (pane.isRefreshing() ? 'origin-center anim-tool-spin' : '')
  const label = () => (pane.isRefreshing() ? 'Refreshing the conversation' : 'Refresh the conversation')
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        onClick={() => pane.refresh()}
        asChild={(triggerProps) => (
          <Button
            {...triggerProps()}
            variant="ghost"
            size="icon-custom"
            class={props.class}
            aria-label={label()}
            disabled={pane.chat().runInProgress() || pane.isRefreshing()}
            aria-busy={pane.isRefreshing()}
          >
            <RefreshCw class={`size-1em block ${spinClass()}`} aria-hidden="true" />
          </Button>
        )}
      />
      <Tooltip.Content>{label()}</Tooltip.Content>
    </Tooltip.Root>
  )
}
