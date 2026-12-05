import type {JSX} from 'solid-js'
import {Icon} from '@conciv/ui-kit-chat'
import {Empty, Loader} from '@conciv/ui-kit-system'

export function PluginLoader(): JSX.Element {
  return (
    <Loader.Root size="sm" translations={{value: () => 'Loading'}}>
      <Loader.Indicator />
    </Loader.Root>
  )
}

export function LoadingState(props: {title: string}): JSX.Element {
  return (
    <div role="status" class="anim-show-delayed flex flex-1 flex-col min-h-0">
      <Empty.Root>
        <Empty.Header>
          <Empty.Media>
            <Icon name="loader-circle" aria-hidden="true" class="size-6 text-chat-text-3 anim-tool-spin" />
          </Empty.Media>
          <Empty.Title>{props.title}</Empty.Title>
        </Empty.Header>
      </Empty.Root>
    </div>
  )
}
