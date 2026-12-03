import {makeQueryUtils} from '@conciv/client'
import {Panel, Plugin, Style, type PanelTab} from '@conciv/frontend-plugin-api'
import {OpaqueUi} from '@internal/frontend-app-api'
import {InsightsPanel} from './insights-panel.js'
import {createView} from './view-state.js'
import pluginCss from './.generated/css.js'

const definition: Plugin.Definition = Plugin.define({
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const ui = OpaqueUi.toInternal(ctx.ui)
    const view = createView()
    const utils = () => makeQueryUtils(ctx.client)
    const tab: PanelTab = {
      id: 'insights',
      title: 'Insights',
      pinned: true,
      label: () => (
        <>
          <ctx.ui.Icon name="list-filter" size="small" />
          Insights
        </>
      ),
    }
    ctx.add(Panel, {
      id: 'insights',
      region: 'pane',
      list: () => [tab],
      render: (props) => <InsightsPanel ui={ui} utils={utils} view={view} sessionId={props.session.id} />,
    })
  },
})

export default definition
