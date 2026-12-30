import {lazy} from 'solid-js'
import pluginCss from './.generated/css.js'
import {terminalDeclarations} from './stores.js'
import TerminalIcon from 'lucide-solid/icons/terminal'
import {createTerminalState} from './terminal-state.js'
import {Panel, type PanelTab, Plugin, Style} from '@conciv/frontend-plugin-api'

const TAB_ID = 'terminal'

const tab: PanelTab = {
  id: TAB_ID,
  title: 'Terminal',
  pinned: true,
  label: () => (
    <>
      <TerminalIcon aria-hidden="true" />
      Terminal
    </>
  ),
}

export default Plugin.define({
  ...terminalDeclarations,
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const terminal = createTerminalState(ctx)

    ctx.add(Panel, {
      id: TAB_ID,
      region: 'pane',
      list: (input) => {
        const known = terminal.supported(input.session.id)
        if (known === true) return [tab]
        if (known === undefined && input.open.includes(TAB_ID)) return [tab]
        return []
      },
      render: (props) => {
        const TerminalPanel = lazy(() =>
          import('./terminal-panel.js').then((panel) => ({default: panel.TerminalPanel})),
        )
        return <TerminalPanel session={props.session} terminal={terminal} />
      },
    })
  },
})
