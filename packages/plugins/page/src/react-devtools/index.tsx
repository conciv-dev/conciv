import {createMemo, Show} from 'solid-js'
import {Panel, SettingsPage, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import type {ReactTree} from '@conciv/frontend-plugin-api/page'
import {DEVTOOLS_CHOICE_KEY, DEVTOOLS_RAN_KEY, DevtoolsChoice, devtoolsWanted, FOLLOW_THIS_PAGE} from './choice.js'
import {ReactDevtoolsPane} from './panel.js'
import {DevtoolsSessionProvider} from './session.js'
import {DEVTOOLS_LABEL, DEVTOOLS_ROW, ReactDevtoolsRow} from './settings.js'

const TAB: PanelTab = {id: 'react-devtools', title: 'React', pinned: true}

export function addReactDevtools(ctx: Context, react: ReactTree): void {
  const choice = ctx.storage.store(DEVTOOLS_CHOICE_KEY, {
    schema: DevtoolsChoice,
    initial: FOLLOW_THIS_PAGE,
    scope: 'global',
  })
  const [installed, setInstalled] = ctx.storage.memory(DEVTOOLS_RAN_KEY, {initial: {hook: false}})
  const sawReact = createMemo((seen: boolean) => seen || react.rootFibers().length > 0, false)
  const enabled = () => devtoolsWanted(choice.value?.enabled, sawReact())

  ctx.add(SettingsPage, {
    id: DEVTOOLS_ROW,
    page: 'general',
    section: 'general',
    title: DEVTOOLS_LABEL,
    entries: [{id: DEVTOOLS_ROW, title: DEVTOOLS_LABEL, keywords: 'react devtools components panel'}],
    render: () => (
      <Show when={sawReact()}>
        <ReactDevtoolsRow
          enabled={enabled}
          installed={() => installed.hook}
          choose={(next) => choice.set({enabled: next})}
        />
      </Show>
    ),
  })

  ctx.add(Panel, {
    id: TAB.id,
    region: 'pane',
    list: () => (sawReact() && enabled() ? [TAB] : []),
    render: () => (
      <DevtoolsSessionProvider
        log={ctx.log}
        markInstalled={() =>
          setInstalled((draft) => {
            draft.hook = true
          })
        }
      >
        <ReactDevtoolsPane roots={() => react.rootFibers()} />
      </DevtoolsSessionProvider>
    ),
  })
}
