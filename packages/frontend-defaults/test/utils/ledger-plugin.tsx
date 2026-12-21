import {Show} from 'solid-js'
import {Panel, Plugin, Slot, usePanel} from '@conciv/frontend-plugin-api'
import type {ShellPlugin} from './mount-shell.js'

export const ledgerPlugin: ShellPlugin = {
  id: 'ledger',
  plugin: Plugin.define({
    setup(ctx) {
      const key = `${ctx.id}:ledger`
      ctx.add(Panel, {
        id: 'ledger',
        region: 'pane',
        list: () => [{id: 'ledger', title: 'Ledger', pinned: true}],
        render: () => <LedgerPanel />,
      })
      ctx.add(Slot, {
        at: 'page.overlay',
        hides: false,
        render: () => (
          <Show when={ctx.sessions.attached()}>
            {(session) => (
              <div>
                <p>{`Ledger: ${ctx.layout.state(key, session())}`}</p>
                <button type="button" onClick={() => ctx.layout.toggle(key, session())}>
                  Toggle ledger
                </button>
                <button type="button" onClick={() => ctx.layout.hide(key, session())}>
                  Hide ledger
                </button>
                <button type="button" onClick={() => ctx.layout.draft('Set up the project')}>
                  Draft the setup
                </button>
              </div>
            )}
          </Show>
        ),
      })
    },
  }),
}

function LedgerPanel() {
  const panel = usePanel()
  return <p>{`Ledger shown: ${panel.visible()}`}</p>
}
