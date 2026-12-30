import {createMemo, Show, type JSX} from 'solid-js'
import {z} from 'zod'
import {Panel, SettingsPage, usePlugin, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import type {ReactTree} from '@conciv/frontend-plugin-api/page'
import {ReactDevtoolsPane} from './panel.js'
import {DevtoolsSessionProvider} from './session.js'

const TAB: PanelTab = {id: 'react-devtools', title: 'React', pinned: true}

const DEVTOOLS_ROW = 'react-devtools-panel'

const DEVTOOLS_LABEL = 'React DevTools panel'

const DEVTOOLS_CHOICE_KEY = 'reactDevtools'

const DEVTOOLS_RAN_KEY = 'reactDevtoolsRan'

const DevtoolsChoice = z.object({enabled: z.boolean().nullable()})

const FOLLOW_THIS_PAGE: z.infer<typeof DevtoolsChoice> = {enabled: null}

type SettingsRowProps = {
  readonly enabled: () => boolean
  readonly installed: () => boolean
  readonly choose: (enabled: boolean) => void
}

function ReactDevtoolsRow(props: SettingsRowProps): JSX.Element {
  const ui = usePlugin().ui
  const stale = () => !props.enabled() && props.installed()

  return (
    <ui.SettingsRow
      id={DEVTOOLS_ROW}
      title={DEVTOOLS_LABEL}
      description="On, conciv shows a React tab beside Chat and Terminal, and opening it installs the React DevTools hook on this page. Off, none of it runs: no hook touched, no backend loaded and no tab."
    >
      <div class="flex gap-2 items-center">
        <Show when={stale()}>
          <span class="text-sm color-muted">The hook it installed stays until this page reloads</span>
          <ui.Button variant="neutral" onClick={() => window.location.reload()}>
            Reload now
          </ui.Button>
        </Show>
        <ui.Switch
          label={DEVTOOLS_LABEL}
          hideLabel
          checked={props.enabled()}
          onChange={(checked: boolean) => props.choose(checked)}
        />
      </div>
    </ui.SettingsRow>
  )
}

export function addReactDevtools(ctx: Context, react: ReactTree): void {
  const choice = ctx.storage.store(DEVTOOLS_CHOICE_KEY, {
    schema: DevtoolsChoice,
    initial: FOLLOW_THIS_PAGE,
    scope: 'global',
  })
  const [installed, setInstalled] = ctx.storage.memory(DEVTOOLS_RAN_KEY, {initial: {hook: false}})
  const sawReact = createMemo((seen: boolean) => seen || react.rootFibers().length > 0, false)
  const enabled = () => choice.value?.enabled ?? sawReact()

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
        roots={() => react.rootFibers()}
        markInstalled={() =>
          setInstalled((draft) => {
            draft.hook = true
          })
        }
      >
        <ReactDevtoolsPane />
      </DevtoolsSessionProvider>
    ),
  })
}
