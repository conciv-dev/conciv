import {expect} from 'vitest'
import {page} from 'vitest/browser'
import type {Engine, EngineFixtures} from '@conciv/backend-test-utils'
import {makeRpcClient} from '@conciv/client'
import {Panel, Plugin, Slot} from '@conciv/frontend-plugin-api'
import {BrowserTabId} from '@conciv/types/chat-types'
import {Button, TextField} from '@conciv/ui-kit-system'
import {mountShell, type ShellPlugin} from './mount-shell.js'

export const shipSentence = 'Ships the release to every customer'

export function releaseDesk(): ShellPlugin {
  return {
    id: 'release-desk',
    plugin: Plugin.define({
      setup(ctx) {
        ctx.add(Slot, {
          at: 'session.header',
          render: () => (
            <>
              <div data-agent-confirm={shipSentence}>
                <Button>Ship the release</Button>
              </div>
              <div data-agent-hidden>
                <TextField label="Signing key" />
              </div>
            </>
          ),
        })
        ctx.add(Panel, {
          id: 'terminal',
          region: 'pane',
          list: () => [{id: 'terminal', title: 'Terminal', pinned: true}],
          render: () => (
            <ctx.ui.Tooltip value="New terminal">
              <ctx.ui.IconButton icon="plus" label="New terminal" variant="ghost" size="small" />
            </ctx.ui.Tooltip>
          ),
        })
      },
    }),
  }
}

export function startEngine(createEngine: EngineFixtures['createEngine']): Promise<Engine> {
  return createEngine({
    permissions: [
      {action: 'agent.act', resource: 'Ship the release', effect: 'allow'},
      {action: 'agent.act', resource: 'New terminal', effect: 'deny'},
    ],
  })
}

export function openTab(engine: Pick<Engine, 'address'>): Promise<BrowserTabId> {
  return makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    .tabs.list({})
    .then(({tabs}) => BrowserTabId.parse(tabs[0]?.id))
}

export async function showWidget(engine: Engine): Promise<BrowserTabId> {
  const shown = await engine.event('tab.opened')
  await mountShell({
    engine: {address: engine.address},
    plugins: [releaseDesk()],
    initialEntries: [`/panel/${engine.session.id}?open=true`],
  })
  await expect.element(page.getByRole('textbox', {name: 'Message the conciv agent'})).toBeVisible()
  await shown.arrived
  return openTab(engine)
}
