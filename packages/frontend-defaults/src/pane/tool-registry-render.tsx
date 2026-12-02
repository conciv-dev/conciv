import {createMemo, mapArray, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {keyBy, mapValues} from 'es-toolkit'
import {ToolRegistry, type Loader, type ToolComponent, type ToolProps} from '@conciv/frontend-plugin-api'
import {GenericTool, ToolErrorCard} from '@conciv/ui-kit-chat/tools'
import {usePluginHost, type Item} from '@internal/frontend-app-api/plugin/host'
import {Contribution, Loaded} from '@internal/frontend-app-api/plugin/render'
import {usePluginsKnown} from '../runtime/plugin/root'
import {useEngineReachability} from '../app/reachability'

type ToolView = {readonly render: ToolComponent} | {readonly loader: Loader<ToolProps>}

function contributed(item: Item<ToolRegistry>, view: ToolView, Fallback: ToolComponent): ToolComponent {
  return (props: ToolProps): JSX.Element => (
    <Contribution plugin={item.plugin} fallback={() => <Fallback {...props} />}>
      {() =>
        'loader' in view ? (
          <Loaded plugin={item.plugin} loader={view.loader} props={props} />
        ) : (
          <Dynamic component={view.render} {...props} />
        )
      }
    </Contribution>
  )
}

function readView(render: ToolComponent | undefined, loader: Loader<ToolProps> | undefined): ToolView | undefined {
  if (loader) return {loader}

  return render && {render}
}

function FailedTool(props: ToolProps): JSX.Element {
  return (
    <ToolErrorCard
      tool={props.tool}
      error={props.error ?? ''}
      defaultOpen={props.defaultOpen}
      open={props.open}
      onOpenChange={props.onOpenChange}
    />
  )
}

type ToolRenders = {readonly name: string; readonly render?: ToolComponent; readonly errorComponent: ToolComponent}

type ToolRender = {
  pending: () => boolean
  render: (name: string) => ToolRenders | undefined
}

export function createToolRender(): ToolRender {
  const host = usePluginHost()
  const known = usePluginsKnown()
  const reachability = useEngineReachability()
  const wrapped = createMemo(
    mapArray(
      () => host.items(ToolRegistry),
      (item): ToolRenders => {
        const view = readView(item.value.render, item.value.loader)
        const failed = readView(item.value.errorComponent, item.value.errorLoader)

        return {
          name: item.value.name,
          render: view && contributed(item, view, GenericTool),
          errorComponent: failed ? contributed(item, failed, FailedTool) : FailedTool,
        }
      },
    ),
  )
  const renders = createMemo(() =>
    mapValues(
      keyBy(wrapped(), (entry) => entry.name),
      (entry) => entry,
    ),
  )
  return {
    pending: () => reachability.locked() === null && !(host.ready() && known() === 'known'),
    render: (name) => renders()[name],
  }
}
