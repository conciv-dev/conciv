import type {JSX} from 'solid-js'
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
    <div role="status" class="anim-pending flex flex-1 flex-col min-h-0">
      <Empty.Root>
        <Empty.Header>
          <Empty.Media variant="icon">
            <Loader.Root size="sm" bare immediate>
              <Loader.Indicator class="size-3.5" />
            </Loader.Root>
          </Empty.Media>
          <Empty.Title>{props.title}</Empty.Title>
        </Empty.Header>
      </Empty.Root>
    </div>
  )
}
