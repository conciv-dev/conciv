import {createMemo, mapArray, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import {keyBy, mapValues} from 'es-toolkit'
import {ToolRegistry, type ToolComponent, type ToolParts, type ToolProps} from '@conciv/frontend-plugin-api'
import {GenericTool, ToolErrorCard} from '@conciv/ui-kit-chat/tools'
import {usePluginHost, type Item} from '@internal/frontend-app-api/plugin/host'
import {Contribution, Loaded} from '@internal/frontend-app-api/plugin/render'
import {usePluginsKnown} from '../runtime/plugin/root'
import {useEngineReachability} from '../app/reachability'

function contributed(item: Item<ToolRegistry>, Fallback: ToolComponent, pick: ChoosePart): ToolComponent | undefined {
  const value = item.value
  const loader = value.loader

  if (!loader) {
    const Inline = pick(value)

    return (
      Inline &&
      ((props: ToolProps): JSX.Element => (
        <Contribution plugin={item.plugin} fallback={() => <Fallback {...props} />}>
          {() => <Dynamic component={Inline} {...props} />}
        </Contribution>
      ))
    )
  }

  return (props: ToolProps): JSX.Element => (
    <Contribution plugin={item.plugin} fallback={() => <Fallback {...props} />}>
      {() => (
        <Loaded plugin={item.plugin} loader={loader} check={isToolParts}>
          {(parts) => <Dynamic component={pick(parts) ?? Fallback} {...props} />}
        </Loaded>
      )}
    </Contribution>
  )
}

type ChoosePart = (parts: {
  readonly render?: ToolComponent
  readonly errorComponent?: ToolComponent
}) => ToolComponent | undefined

function isToolParts(part: unknown): part is ToolParts {
  return typeof part === 'object' && part !== null && 'render' in part && typeof part.render === 'function'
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
        return {
          name: item.value.name,
          render: contributed(item, GenericTool, (parts) => parts.render),
          errorComponent: contributed(item, FailedTool, (parts) => parts.errorComponent) ?? FailedTool,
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
