import {createMemo, type ParentProps} from 'solid-js'
import {LayerAreaContext} from '@conciv/ui-kit-system'
import {AgentOwnerScope} from '@conciv/ui-kit-system/agent'
import {PLUGIN_AREA_ATTRIBUTE} from '../lib/plugin-fence'

export function PluginArea(props: ParentProps<{plugin: string}>) {
  const area = createMemo(() => ({[PLUGIN_AREA_ATTRIBUTE]: props.plugin}))

  return (
    <div {...area()} class="contents">
      <LayerAreaContext.Provider value={area}>
        <AgentOwnerScope owner={props.plugin}>{props.children}</AgentOwnerScope>
      </LayerAreaContext.Provider>
    </div>
  )
}
